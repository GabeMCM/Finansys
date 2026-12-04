# TASK-008 — Registros de Decisão Arquitetural (Gestão Completa de Categorias e Subcategorias)

- **Projeto:** SaaS de Gestão Financeira Multiempresa / Multicontexto
- **Demanda:** TASK-008 (Gestão Completa de Categorias e Subcategorias, Hierarquia 2 Níveis, Mesclagem Segura e Criação *Inline*)
- **Data:** 2026-12-04
- **Responsável:** Solution Architect
- **Documentos Relacionados:**
  - Requisitos Aprovados: [TASK-008-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-008-requirements.md)
  - Arquitetura Etapa 9: [TASK-008-architecture.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/architecture/TASK-008-architecture.md)
  - ADRs Anteriores: [TASK-001-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-001-adr.md) a [TASK-007-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-007-adr.md)
  - Controle da Demanda: [TASK-008.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-008.md)

---

## Índice de Decisões

| ID | Título | Status | Origem / Regra Associada |
| :--- | :--- | :--- | :--- |
| **ADR-032** | Personalização Visual com Paleta Editorial Controlada (`color_token`, `icon_name`, `sort_order`) e Blindagem de 2 Níveis + `is_system` via Trigger PostgreSQL | Aprovado em Arquitetura (`PD-03`, `PD-05`) | `PD-03`, `PD-05`, `RF-096`, `RF-097`, `RF-101`, `RNF-063`, `RNF-065` |
| **ADR-033** | Contagem Real Unificada de Vínculos em Lote na Listagem de Categorias e Tela Dedicada `"Categorias & Subcategorias"` | Aprovado em Arquitetura (`PD-01`) | `PD-01`, `RF-094`, `RF-095`, `RNF-064` |
| **ADR-034** | Atomicidade em Cascata de `reparent`, Exclusão Segura, Inativação Coordenada e `merge` com Preservação de Ciclos Fechados e Recálculo Indexado | Aprovado em Arquitetura (`PD-02`, `PD-03`) | `PD-02`, `PD-03`, `RF-097`–`RF-099`, `RNF-062` |
| **ADR-035** | Herança com Override Fino de Classificação DRE em Subcategorias e Seletor Unificado `CategorySubcategorySelector` para Criação Rápida *Inline* | Aprovado em Arquitetura (`PD-03`, `PD-04`) | `PD-03`, `PD-04`, `RF-096`, `RF-100`, `RNF-066` |

---

## ADR-032: Personalização Visual com Paleta Editorial Controlada (`color_token`, `icon_name`, `sort_order`) e Blindagem de 2 Níveis + `is_system` via Trigger PostgreSQL

- **Status:** Proposto conforme Decisões PO Aprovadas (`PD-03`, `PD-05`)
- **Data:** 2026-12-04

### Contexto
Até a Etapa 8, a tabela `categories` possuía apenas nome, natureza, classificação DRE e código de sistema, sem personalização visual nem proteção estrutural física no PostgreSQL impedindo um 3º nível acidental (`parent -> child -> grandchild`), divergência de natureza entre pai e filha, subcategoria ativa sob pai inativo ou mutação destrutiva direta em categorias de sistema (`system_code IS NOT NULL`).

### Decisão Adotada
1. **Atributos Visuais Controlados (`PD-05` Opção A):**
   - Adicionar `color_token TEXT NULL`, `icon_name TEXT NULL` e `sort_order INT NOT NULL DEFAULT 0` na tabela `categories` via migração `0008_categories_management_stage9.sql`.
   - Utilizar uma **paleta editorial fechada de tokens semânticos** (`'slate' | 'cobalt' | 'teal' | 'emerald' | 'olive' | 'amber' | 'terracotta' | 'rose' | 'plum' | 'graphite'`) e lista curada de ícones (`icon_name`), garantindo adaptação automática aos temas Claro Editorial e Ardósia Escuro sem cores neon (`RNF-065`).
   - A ordenação padrão da listagem usa `sort_order ASC, lower(name) ASC`: enquanto `sort_order = 0`, preserva 100% a ordenação alfabética natural atual; quando personalizado, respeita a ordem definida pelo gestor. Subcategorias herdam visualmente o `color_token` da categoria pai.
2. **Integridade Física em 2 Níveis e Proteção de Sistema (`RNF-063`, `RF-101`):**
   - Adicionar `CHECK (parent_id IS NULL OR parent_id <> id)` e `CHECK (sort_order >= 0)`.
   - Criar trigger `BEFORE INSERT OR UPDATE OR DELETE ON categories` (`enforce_category_tree_integrity()`) garantindo em nível físico:
     - Bloqueio de `DELETE` e de inativação/rebaixamento/troca de natureza em registros com `system_code IS NOT NULL`;
     - Bloqueio de 3º nível (se `NEW.parent_id IS NOT NULL`, o pai deve ter `parent_id IS NULL`, e o próprio registro `NEW.id` não pode possuir filhos);
     - Exigência de mesma `nature` entre pai e subcategoria;
     - Proibição de existir subcategoria `is_active = true` vinculada a categoria pai `is_active = false`.

### Alternativas Consideradas e Motivo do Descarte
- **Permitir qualquer `#RRGGBB` arbitrário do usuário (`color_hex`):** Quebraria contraste em modo escuro e descaracterizaria a sobriedade *Precision Ledger Editorial*.
- **Validar limite de 2 níveis apenas na camada TypeScript:** Deixaria o banco vulnerável a inconsistências em futuras migrações ou scripts diretos.

### Consequências e Mitigações
- **Positivas:** Árvore rigorosamente limitada a 2 níveis no banco e na API; visual sóbrio com leitura instantânea em seletores e gráficos.
- **Negativas / Riscos:** Na inativação em cascata ou reativação em cascata, a ordem de escrita SQL precisa respeitar a invariante do trigger por linha.
- **Mitigação:** Na inativação em cascata, atualizar filhas para `is_active = false` **antes** do pai; na reativação coordenada de subcategoria cujo pai está inativo, atualizar o pai para `is_active = true` **antes** da subcategoria.

---

## ADR-033: Contagem Real Unificada de Vínculos em Lote na Listagem de Categorias e Tela Dedicada `"Categorias & Subcategorias"`

- **Status:** Proposto conforme Decisão PO Aprovada (`PD-01`)
- **Data:** 2026-12-04

### Contexto
Categorias ficavam escondidas na segunda aba de `"Contextos & Categorias"`, e usuários não tinham visibilidade de quantos lançamentos, recorrências, compras no cartão, compromissos, orçamentos ou indexações percentuais dependiam de cada categoria antes de editar, inativar, excluir ou mesclar.

### Decisão Adotada
1. **Navegação Dedicada (`PD-01` Opção A, `RF-094`):**
   - Separar `"Categorias & Subcategorias"` para item próprio na seção de Governança da barra lateral (`AppShell.tsx`) na rota dedicada `/settings/categories` (alinhada ao lado de `"Centros de Custo"` e `"Contextos Financeiros"`), mantendo `/settings/contexts` exclusivamente para contextos financeiros.
2. **Contagem Agregada em Lote Sem N+1 (`RF-095.2`, `RNF-064`):**
   - Enriquecer `GET /api/v1/contexts/:contextId/categories` com query parameter opcional `includeUsageCounts` (default `true` ou booleano explícito) retornando `usageCounts` por categoria/subcategoria mediante 1 lote paralelo (`Promise.all`) de queries `GROUP BY` indexadas dentro da transação RLS:
     - `financial_entries` (distinguindo total e registros dentro de `annual_cycles` com `status = 'CLOSED'`), `recurrence_rules`, `financial_commitments`, `credit_card_purchases`, `credit_card_invoice_items`, `annual_budget_items`, `what_if_adjustments` (`target_category_id`) e referências indexadas da Etapa 8 (`index_base_category_id` / `index_base_subcategory_id`).
   - Categorias raiz exibem `directLinksCount` (itens sem subcategoria), `subcategoriesCount`, `totalLinksCount` (rollup direto + filhas, sem dupla contagem) e `closedCycleLinksCount`.

### Alternativas Consideradas e Motivo do Descarte
- **Criar um endpoint separado por categoria para buscar contagem sob demanda (`N+1`):** Degradaria a percepção instantânea ao abrir a árvore e impediria bloquear/desabilitar botões de exclusão imediatamente na listagem.

### Consequências e Mitigações
- **Positivas:** Árvore informativa carregada em uma única chamada HTTP < 300 ms (`RNF-064`); decisão segura antes de excluir/mesclar/inativar.
- **Negativas / Riscos:** Crescimento no número de queries paralelas em contextos com alto volume.
- **Mitigação:** Índices compostos dedicados na migração `0008` sobre `(organization_id, context_id, category_id)` e `(organization_id, context_id, subcategory_id)` nos módulos consumidores.

---

## ADR-034: Atomicidade em Cascata de `reparent`, Exclusão Segura, Inativação Coordenada e `merge` com Preservação de Ciclos Fechados e Recálculo Indexado

- **Status:** Proposto conforme Decisões PO Aprovadas (`PD-02`, `PD-03`)
- **Data:** 2026-12-04

### Contexto
Movimentar uma subcategoria entre categorias pai, promover/rebaixar nós ou mesclar categorias duplicadas afeta chaves compostas `(category_id, subcategory_id)` e `(index_base_category_id, index_base_subcategory_id)` espalhadas por 7 módulos financeiros — além de exigir proteção ao histórico de ciclos anuais já `CLOSED` (`RF-028`, `PD-02`) e sincronia com o motor de despesas indexadas da Etapa 8 (`TASK-007`).

### Decisão Adotada
1. **Reorganização Hierárquica Atômica (`POST /contexts/:contextId/categories/:categoryId/reparent`):**
   - Suporta os 3 movimentos (`targetParentId = null` para promover subcategoria a raiz; `targetParentId = newParentId` para mover subcategoria ou rebaixar raiz sem filhas), validando unicidade de nome, mesma `nature`, destino raiz ativo e ausência de filhos ao rebaixar.
   - Atualiza `categories.parent_id` primeiro (para satisfazer o trigger `enforce_indexed_target_is_income()` da `0007`) e propaga atomicamente `(category_id, subcategory_id)` e `(index_base_category_id, index_base_subcategory_id)` em todas as tabelas vinculadas na mesma `TenantTransaction`, acionando `RevenueIndexationCascadePort` caso a categoria movida seja `INCOME` (recalculando despesas indexadas por categoria-pai antiga e nova!).
2. **Exclusão Definitiva Estrita (`DELETE /contexts/:contextId/categories/:categoryId`):**
   - Adquire lock `FOR UPDATE` sobre a linha em `categories` + locks preventivos de consistência, exige `systemCode IS NULL`, `childrenCount === 0` e `totalLinksCount === 0` em todas as 8 origens. Caso exista qualquer vínculo ou filha, retorna `422 CATEGORY_HAS_LINKS` com contagem exata e orientação humana para `Inativar` ou `Mesclar`.
3. **Inativação e Reativação Coordenadas (`PATCH /contexts/:contextId/categories/:categoryId`):**
   - Inativar categoria raiz com subcategorias filhas ativas sem `cascadeInactive: true` retorna `422` informando quantas filhas ativas serão afetadas; com `cascadeInactive: true`, inativa primeiro as filhas e em seguida o pai.
   - Reativar subcategoria cujo pai está inativo exige `reactivateParent: true` (reativando o pai primeiro).
4. **Mesclagem / Substituição Atômica (`POST /contexts/:contextId/categories/:categoryId/merge`):**
   - Migra atomicamente todos os vínculos da origem para o destino (mesma natureza, destino ativo e diferente da origem).
   - **Política de Ciclos Fechados (`PD-02` Opção A):**
     - `closedCyclesPolicy: "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE"` (padrão seguro): migra ciclos abertos/futuros, recorrências, compromissos, compras/faturas de anos não fechados, orçamentos abertos e simulações vinculadas a ciclos não fechados, preservando intactos os registros em ciclos `CLOSED` na origem e arquivando (`is_active = false`) a origem;
     - `closedCyclesPolicy: "MIGRATE_ALL_WITH_OVERRIDE"`: invoca `ClosedCycleGuard` (exigindo permissão `cycle:override_closed` e justificativa >= 5 caracteres), migra inclusive registros em ciclos fechados marcando `has_post_close_adjustments = true` e libera `afterMergeAction: "ARCHIVE" | "DELETE"`.
   - Em categorias `INCOME`, dispara `RevenueIndexationCascadePort` para recalcular despesas indexadas tanto da origem quanto do destino.

### Alternativas Consideradas e Motivo do Descarte
- **Migrar sempre todos os ciclos fechados sem aviso nem justificativa:** Violaria a governança de imutabilidade de ciclos fechados estabelecida desde o Marco 2 (`RF-028`, `ADR-009`).
- **Permitir exclusão por `ON DELETE CASCADE`:** Apagaria lançamentos financeiros históricos destruindo extratos bancários e DRE.

### Consequências e Mitigações
- **Positivas:** Zero registros órfãos, zero dessincronia entre `category_id` e `subcategory_id`, preservação do histórico bancário/DRE e rastreabilidade completa em `audit_logs`.
- **Negativas / Riscos:** Concorrência entre dois gestores manipulando a mesma árvore simultaneamente.
- **Mitigação:** Bloqueio `SELECT ... FOR UPDATE` sobre origem, destino e categoria pai em todas as mutações estruturais.

---

## ADR-035: Herança com Override Fino de Classificação DRE em Subcategorias e Seletor Unificado `CategorySubcategorySelector` para Criação Rápida *Inline*

- **Status:** Proposto conforme Decisões PO Aprovadas (`PD-03`, `PD-04`)
- **Data:** 2026-12-04

### Contexto
A inspeção do código atual detectou duas lacunas funcionais ligadas aos requisitos `RF-096.2` e `RF-100`:
1. `OrganizationModuleService.createCategory` ignorava a `dreClassification` da categoria pai ao criar subcategoria sem classificação explícita, e `ReportingService.loadNormalizedDreSourcesInTx` lia apenas `cat?.dreClassification` em vez de priorizar `sub?.dreClassification ?? cat?.dreClassification`;
2. Os 4 formulários operacionais (`QuickEntryDrawer`, `CardPurchaseDrawer`, `RecurrenceRuleDrawer`, `CommitmentDrawer`) implementam seletores de categoria/subcategoria separados, ocultando o campo subcategoria quando não existem subcategorias cadastradas e sem fluxo de criação inline.

### Decisão Adotada
1. **Herança + Override Real no DRE (`PD-03` Opção A):**
   - Na criação de subcategoria com `dreClassification` omitida/nula, `OrganizationModuleService.createCategory` herda automaticamente a `dreClassification` efetiva da categoria pai.
   - O usuário pode ajustar opcionalmente a `dreClassification` individual da subcategoria (compatível com a `nature`).
   - `ReportingService` passa a resolver `sub?.dreClassification ?? cat?.dreClassification` em lançamentos, itens de fatura de cartão e drill-down do DRE, garantindo que o ajuste fino na subcategoria reflita exatamente na linha correspondente do DRE (`Cenário 09`).
2. **Componente Único Compartilhado `CategorySubcategorySelector` (`PD-04` Opção A, `RF-100`):**
   - Criar `apps/web/src/shared/ui/CategorySubcategorySelector.tsx` encapsulando:
     - Seletor visual de `Categoria` (com bolinha da cor editorial e ícone sutil) e seletor de `Subcategoria` sempre visível quando uma categoria está selecionada (mesmo com 0 subcategorias!);
     - Ação discreta `+ Nova` em ambos os campos quando o usuário possui `category:manage` no contexto;
     - Mini-popover/formulário sobreposto (sem fechar o drawer pai nem alterar estado de descrição/valor/data/parcelas — `RNF-066`) solicitando apenas `Nome` (+ expansão opcional discreta para Classificação DRE/Cor);
     - Callback automático de `refreshWorkspace()` e seleção imediata do item recém-criado no formulário em andamento.

### Alternativas Consideradas e Motivo do Descarte
- **Duplicar lógica de popover inline em cada um dos 4 drawers:** Geraria 4x mais código duplicado e divergência de comportamento/permissão.

### Consequências e Mitigações
- **Positivas:** UX uniforme, ágil e fiel às permissões granulares (`category:manage`); suporte real a detalhamento fino Fixo vs. Variável dentro de uma mesma categoria no DRE.
- **Negativas / Riscos:** Quando `dreClassification` da categoria pai for alterada posteriormente, subcategorias que herdavam a classificação anterior precisam de comportamento previsível.
- **Mitigação:** Expor `propagateDreToChildren?: boolean` (default `true` apenas para subcategorias que ainda correspondiam à classificação anterior do pai, preservando overrides explícitos do usuário).

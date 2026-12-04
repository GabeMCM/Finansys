# TASK-008 — Arquitetura Técnica: Gestão Completa de Categorias e Subcategorias

- **ID da Demanda:** TASK-008
- **Etapa do Roadmap:** Etapa 9 — Gestão Completa de Categorias, Subcategorias de 2 Níveis, Reorganização, Mesclagem e Criação *Inline*
- **Status:** Arquitetura Concluída (`PD-01` a `PD-05` Opção A Aprovadas pelo PO)
- **Data:** 2026-12-04
- **Responsável:** Solution Architect
- **Referências:**
  - Requisitos Aprovados: [TASK-008-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-008-requirements.md)
  - ADRs Etapa 9: [TASK-008-adr.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/decisions/TASK-008-adr.md) (`ADR-032` a `ADR-035`)
  - Controle da Demanda: [TASK-008.md](file:///home/capgestec/projetos/Controle_Financeiro/.tasks/active/TASK-008.md)

---

## 1. Visão Geral e Mapeamento dos Requisitos (`PD-01` a `PD-05`)

A **TASK-008** transforma o cadastro hoje oculto e limitado de categorias em uma **gestão completa, intuitiva e estruturalmente protegida em 2 níveis (`Categoria Raiz ➔ Subcategoria`)**, garantindo integridade atômica em todos os 7 módulos consumidores da plataforma e eliminando interrupções nos formulários operacionais diários.

```mermaid
flowchart TD
    UI["Frontend (Menu -> Categorias & Subcategorias + Seletor Inline em 4 Drawers)"] -->|"HTTP JSON"| Routes["organization.routes.ts (/api/v1/contexts/:contextId/categories/*)"]
    Routes -->|"Permissao category:read / category:manage"| OrgSvc["OrganizationModuleService (Tx RLS + FOR UPDATE)"]

    OrgSvc -->|"0008 + Trigger 2 Niveis"| Cats["categories (color_token, icon_name, sort_order)"]
    OrgSvc -->|"Contagem / Reparent / Merge Atomico"| Modules["8 Fontes Vinculadas (entries, recurrences, commitments, cards, budgets, what_if, indexacoes)"]
    OrgSvc -->|"Se merged/moved em Ciclo Fechado"| Guard["ClosedCycleGuard (cycle:override_closed)"]
    OrgSvc -->|"Se natureza INCOME afetada"| Cascade["RevenueIndexationCascadePort (Recalculo Etapa 8)"]
    OrgSvc -->|"Antes/Depois + Contagem"| Audit["AuditService (append-only)"]
    DRE["ReportingService (DRE + Drill-down)"] -->|"sub?.dreClassification ?? cat?.dreClassification"| Cats
```

| Decisão Aprovada (`PO`) | Escopo Arquitetural Implementado |
| :--- | :--- |
| **`PD-01` Opção A (Menu Dedicado)** | Rota `/settings/categories` separada de `/settings/contexts`, exposta diretamente na barra lateral (`AppShell`) como `"Categorias & Subcategorias"` para `category:read`. |
| **`PD-02` Opção A (Exclusão, Cascata & Mesclagem)** | Exclusão física somente com `0` filhas e `0` vínculos; inativação de pai com confirmação `cascadeInactive`; mesclagem atômica entre mesma natureza preservando ciclos `CLOSED` por padrão (arquivando origem) ou migrando integralmente com `ClosedCycleGuard`. |
| **`PD-03` Opção A (Hierarquia 2 Níveis & DRE)** | Operação `reparent` atômica (mover subcategoria, promover a raiz, rebaixar raiz sem filhas); subcategorias herdam `dreClassification` do pai na criação e permitem ajuste fino refletido no `ReportingService`. |
| **`PD-04` Opção A (Criação Rápida *Inline*)** | Componente único `CategorySubcategorySelector` nos drawers de Lançamento Rápido, Compra no Cartão, Recorrência e Compromisso, exibindo `+ Nova` para Categoria e Subcategoria (mesmo quando houver 0 subcategorias) apenas para `category:manage`. |
| **`PD-05` Opção A (Cor, Ícone & Ordem)** | Paleta editorial discreta (`color_token`), lista curada de ícones (`icon_name`) e `sort_order` (default `0`, preservando ordem alfabética inicial). |

---

## 2. Estrutura de Arquivos e Camadas DDD

```text
packages/contracts/src/
├── common/
│   └── errors.ts                     # + ErrorCode: CATEGORY_HAS_LINKS, CATEGORY_MAX_DEPTH_EXCEEDED,
│                                     #   CATEGORY_NATURE_MISMATCH, CATEGORY_INACTIVE_PARENT
└── organization.ts                   # + CategoryColorTokenSchema, CategoryIconNameSchema, CategoryUsageBreakdownDtoSchema;
                                      #   + colorToken, iconName, sortOrder, usageCounts em CategoryDto / Create / Update;
                                      #   + ReparentCategoryRequest/Response, MergeCategoryRequest/Response,
                                      #     ReorderCategoriesRequest, cascadeInactive / reactivateParent em Update

apps/api/
├── drizzle/
│   └── 0008_categories_management_stage9.sql
└── src/
    ├── app.ts                        # Injeta ClosedCycleGuard e RevenueIndexationCascadePort em OrganizationModuleService
    └── modules/
        ├── organization/
        │   ├── infrastructure/
        │   │   └── schema.ts         # colorToken, iconName, sortOrder em categories
        │   ├── application/
        │   │   ├── seed-default-categories.ts  # Defaults opcionais de colorToken/iconName em categorias seed
        │   │   ├── category-usage-queries.ts   # Queries paralelas em lote (GROUP BY) das 8 fontes por contexto
        │   │   └── organization-service.ts     # listCategories enriquecido, create/update coordenados,
        │   │                                   # reparentCategory, deleteCategory, mergeCategory, reorderCategories
        │   └── interface/http/
        │       └── organization.routes.ts      # GET/POST/PATCH/DELETE + /reorder, /reparent, /merge
        └── reporting/
            └── application/
                └── reporting-service.ts        # Priorizar sub?.dreClassification ?? cat?.dreClassification no DRE

apps/web/src/
├── shared/
│   ├── api/services.ts               # contextsApi: updateCategory, deleteCategory, reparentCategory, mergeCategory, reorderCategories
│   ├── errors/humanizeError.ts       # Mensagens PT-BR claras para novos ErrorCodes e avisos
│   ├── layout/AppShell.tsx           # Item próprio "Categorias & Subcategorias" (/settings/categories)
│   └── ui/CategorySubcategorySelector.tsx  # Seletor + criação rápida inline sem perda de estado (PD-04)
└── features/
    ├── settings/
    │   ├── ContextsCategoriesPage.tsx  # Passa a focar em Contextos Financeiros (ou redirecionar aba)
    │   └── CategoriesPage.tsx          # Nova página dedicada (árvore 2 níveis, busca, filtros, contagens, modais Merge/Reparent/Delete)
    ├── ledger/QuickEntryDrawer.tsx     # Usa CategorySubcategorySelector
    ├── cards/CardPurchaseDrawer.tsx    # Usa CategorySubcategorySelector
    └── planning/
        ├── RecurrenceRuleDrawer.tsx    # Usa CategorySubcategorySelector
        └── CommitmentDrawer.tsx        # Usa CategorySubcategorySelector
```

---

## 3. Modelagem de Banco e Migração `0008_categories_management_stage9.sql`

### 3.1. Alterações na Tabela `categories` e Constraints Estruturais

1. **Novas Colunas Visuais e de Ordenação (`PD-05`):**
   ```sql
   ALTER TABLE categories
     ADD COLUMN IF NOT EXISTS color_token TEXT,
     ADD COLUMN IF NOT EXISTS icon_name TEXT,
     ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0;

   ALTER TABLE categories
     ADD CONSTRAINT categories_no_self_parent_chk
       CHECK (parent_id IS NULL OR parent_id <> id),
     ADD CONSTRAINT categories_sort_order_nonneg_chk
       CHECK (sort_order >= 0),
     ADD CONSTRAINT categories_color_token_chk
       CHECK (
         color_token IS NULL
         OR color_token IN (
           'slate', 'cobalt', 'teal', 'emerald', 'olive',
           'amber', 'terracotta', 'rose', 'plum', 'graphite'
         )
       ),
     ADD CONSTRAINT categories_icon_name_chk
       CHECK (
         icon_name IS NULL
         OR icon_name IN (
           'home', 'utensils', 'car', 'heart-pulse', 'graduation-cap',
           'zap', 'gamepad-2', 'briefcase', 'shopping-bag', 'wallet',
           'landmark', 'piggy-bank', 'plane', 'paw-print', 'wrench',
           'repeat', 'receipt', 'tag', 'percent', 'shield-check'
         )
       );
   ```

2. **Trigger Estrutural de Árvore de 2 Níveis e Proteção de Sistema (`RNF-063`, `RF-101`):**
   ```sql
   CREATE OR REPLACE FUNCTION enforce_category_tree_integrity() RETURNS trigger AS $$
   DECLARE
     v_parent_id UUID;
     v_parent_parent_id UUID;
     v_parent_nature TEXT;
     v_parent_active BOOLEAN;
   BEGIN
     IF TG_OP = 'DELETE' THEN
       IF OLD.system_code IS NOT NULL THEN
         RAISE EXCEPTION 'System categories cannot be deleted' USING ERRCODE = '42501';
       END IF;
       RETURN OLD;
     END IF;

     IF TG_OP = 'UPDATE' AND OLD.system_code IS NOT NULL THEN
       IF NEW.system_code IS DISTINCT FROM OLD.system_code
          OR NEW.is_active = false
          OR NEW.parent_id IS NOT NULL
          OR NEW.nature <> OLD.nature
       THEN
         RAISE EXCEPTION 'System categories cannot be disabled, reparented, or change nature' USING ERRCODE = '42501';
       END IF;
     END IF;

     IF NEW.parent_id IS NOT NULL THEN
       SELECT id, parent_id, nature, is_active
       INTO v_parent_id, v_parent_parent_id, v_parent_nature, v_parent_active
       FROM categories
       WHERE id = NEW.parent_id
         AND organization_id = NEW.organization_id
         AND context_id = NEW.context_id;

       IF v_parent_id IS NULL THEN
         RAISE EXCEPTION 'Parent category must belong to the same organization and context' USING ERRCODE = '23503';
       END IF;

       IF v_parent_parent_id IS NOT NULL THEN
         RAISE EXCEPTION 'Categories support at most 2 hierarchy levels' USING ERRCODE = '23514';
       END IF;

       IF v_parent_nature <> NEW.nature THEN
         RAISE EXCEPTION 'Subcategory nature must match parent category nature' USING ERRCODE = '23514';
       END IF;

       IF NEW.is_active = true AND v_parent_active = false THEN
         RAISE EXCEPTION 'Active subcategory cannot belong to an inactive parent category' USING ERRCODE = '23514';
       END IF;

       IF TG_OP = 'UPDATE' AND EXISTS (
         SELECT 1 FROM categories ch
         WHERE ch.parent_id = NEW.id
           AND ch.organization_id = NEW.organization_id
           AND ch.context_id = NEW.context_id
       ) THEN
         RAISE EXCEPTION 'Root category with child subcategories cannot be demoted' USING ERRCODE = '23514';
       END IF;
     END IF;

     IF TG_OP = 'UPDATE' AND NEW.is_active = false AND OLD.is_active = true THEN
       IF EXISTS (
         SELECT 1 FROM categories ch
         WHERE ch.parent_id = NEW.id
           AND ch.organization_id = NEW.organization_id
           AND ch.context_id = NEW.context_id
           AND ch.is_active = true
       ) THEN
         RAISE EXCEPTION 'Parent category cannot be deactivated while active subcategories exist' USING ERRCODE = '23514';
       END IF;
     END IF;

     RETURN NEW;
   END;
   $$ LANGUAGE plpgsql;

   DROP TRIGGER IF EXISTS trg_categories_tree_integrity ON categories;
   CREATE TRIGGER trg_categories_tree_integrity
     BEFORE INSERT OR UPDATE OR DELETE ON categories
     FOR EACH ROW EXECUTE FUNCTION enforce_category_tree_integrity();
   ```
   > **Ordem SQL Obrigatória nas Mutações Coordenadas:** Para satisfazer o trigger linha a linha sem precisar de triggers diferidos:
   > - Na **inativação em cascata**, atualizar primeiro as subcategorias filhas (`is_active = false`) e em seguida o pai (`is_active = false`).
   > - Na **reativação de subcategoria cujo pai está inativo**, atualizar primeiro o pai (`is_active = true`) e em seguida a subcategoria (`is_active = true`).

3. **Índices para Listagem e Contagem Rápida de Vínculos (`RNF-064`):**
   ```sql
   CREATE INDEX IF NOT EXISTS categories_ctx_tree_order_idx
     ON categories (organization_id, context_id, parent_id, is_active, sort_order, lower(name));

   CREATE INDEX IF NOT EXISTS entries_ctx_cat_sub_idx
     ON financial_entries (organization_id, context_id, category_id, subcategory_id);

   CREATE INDEX IF NOT EXISTS entries_ctx_subcat_idx
     ON financial_entries (organization_id, context_id, subcategory_id)
     WHERE subcategory_id IS NOT NULL;

   CREATE INDEX IF NOT EXISTS rec_ctx_cat_sub_idx
     ON recurrence_rules (organization_id, context_id, category_id, subcategory_id);

   CREATE INDEX IF NOT EXISTS comm_ctx_cat_sub_idx
     ON financial_commitments (organization_id, context_id, category_id, subcategory_id);

   CREATE INDEX IF NOT EXISTS cc_purch_ctx_cat_sub_idx
     ON credit_card_purchases (organization_id, context_id, category_id, subcategory_id);

   CREATE INDEX IF NOT EXISTS cc_items_ctx_cat_sub_idx
     ON credit_card_invoice_items (organization_id, context_id, category_id, subcategory_id);
   ```
   - A política PostgreSQL 18 **RLS fail-closed** existente em `categories` (`tenant_isolation_policy` usando `organization_id = app_current_org_id()`) e todos os `GRANT SELECT, INSERT, UPDATE, DELETE` em `finance_app` permanecem integralmente ativos e protegidos.

---

## 4. Especificação das Operações Avançadas de Domínio & Backend

### 4.1. Listagem Enriquecida e Contagem Exata em Lote (`GET /contexts/:contextId/categories`)

`listCategories(organizationId, userId, contextId, query)` executa dentro de `uow.withTenant`:
1. Valida permissão `category:read` no `contextId` e existência do contexto no tenant.
2. Carrega todas as categorias do contexto ordenadas por `nature ASC, sort_order ASC, lower(name) ASC` (aplicando filtros opcionais `nature`, `includeInactive`, `search`, `dreClassification`).
3. Quando `includeUsageCounts = true` (padrão `true`), executa `Promise.all` de queries agregadas (`GROUP BY category_id, subcategory_id`) nas **8 origens**:
   - `financial_entries` (separando total geral e registros pertencentes a anos/ciclos de `annual_cycles` com `status = 'CLOSED'`, usando `competence_date` / `annual_cycle_id`);
   - `recurrence_rules`;
   - `financial_commitments`;
   - `credit_card_purchases` (considerando `EXTRACT(YEAR FROM purchase_date)::int` em ciclos `CLOSED`);
   - `credit_card_invoice_items` (considerando `EXTRACT(YEAR FROM occurred_date)::int` em ciclos `CLOSED`);
   - `annual_budget_items` (separando ciclos abertos vs `annual_cycle_id` em ciclos `CLOSED`);
   - `what_if_adjustments` (`target_category_id`, separando simulações cujo `base_annual_cycle_id` está `CLOSED` vs aberto);
   - Referências percentuais da Etapa 8 (`amount_mode = 'PERCENTAGE_OF_REVENUE'`): `financial_entries` (`index_base_category_id`, `index_base_subcategory_id`), `recurrence_rules` (`index_base_category_id`, `index_base_subcategory_id`) e `annual_budget_items` (`index_base_category_id`, `index_base_subcategory_id`).
4. **Regra Anti-Dupla Contagem na Agregação:**
   - Para uma **subcategoria `S`**: seus vínculos são os registros que possuem `subcategory_id = S` (mais `what_if_adjustments.target_category_id = S` e indexações `index_base_subcategory_id = S`).
   - Para uma **categoria raiz `P`**:
     - `directLinksCount`: registros onde `category_id = P AND subcategory_id IS NULL` (mais `what_if_adjustments.target_category_id = P` e indexações `index_base_category_id = P AND index_base_subcategory_id IS NULL`);
     - `childrenCount`: total de subcategorias filhas (`parent_id = P`);
     - `totalLinksCount`: `directLinksCount` + soma de `totalLinksCount` de todas as suas subcategorias filhas (exibição clara na árvore sem somar o mesmo lançamento duas vezes).

### 4.2. Criação e Edição Completa (`POST` & `PATCH`)

1. **`createCategory` (`category:manage`):**
   - Valida pai (se `parentId != null`): deve pertencer ao mesmo `(organizationId, contextId)`, ter `parentId === null` (bloqueia 3º nível com `422 CATEGORY_MAX_DEPTH_EXCEEDED`), estar `isActive === true` (ou `422 CATEGORY_INACTIVE_PARENT`), e ter `parent.nature === input.nature` (ou `422 CATEGORY_NATURE_MISMATCH`).
   - **Herança DRE (`PD-03`):** Se `parentId != null` e `input.dreClassification` for omitida/`null`, herda automaticamente a classificação DRE efetiva da categoria pai! Se informada explicitamente, valida compatibilidade com `nature`.
   - Grava `colorToken` (apenas para raiz; em subcategorias aceita `null` pois herdam visualmente do pai), `iconName` e `sortOrder`.

2. **`updateCategory` (`category:manage`):**
   - Busca a categoria com `SELECT ... FOR UPDATE`; se não existir no tenant/contexto, grava `ANOMALOUS_RESOURCE_ACCESS` e retorna `404`.
   - **Proteção de Sistema (`RF-101`):** Se `existing.systemCode !== null`: bloqueia `isActive === false`, tentativa de alteração incompatível de `dreClassification` ou rebaixamento hierárquico (`SYSTEM_CATEGORY_IMMUTABLE`).
   - **Unicidade de Nome (`RF-096.3`):** Normaliza `name.trim()`; se mudar, verifica colisões case-insensitive no mesmo nível (`parent_id IS NULL` com mesma `nature`, ou `parent_id = existing.parentId`), traduzindo `23505` / `cat_root_uq` / `cat_sub_uq` para `409 CONFLICT` em português claro.
   - **Inativação Coordenada (`RF-098.2`):** Se `input.isActive === false` e `existing.parentId === null`, conta filhas ativas:
     - Se `activeChildrenCount > 0` e `!input.cascadeInactive`: rejeita com `422 CATEGORY_INACTIVE_PARENT` informando o número exato de subcategorias filhas ativas que serão inativadas caso o usuário confirme `cascadeInactive: true`.
     - Se `input.cascadeInactive === true`: inativa primeiro todas as subcategorias filhas (`UPDATE categories SET is_active = false WHERE parent_id = existing.id`) e depois inativa a categoria pai!
   - **Reativação Coordenada:** Se `input.isActive === true` e `existing.parentId !== null`, verifica se o pai está inativo: se estiver e `!input.reactivateParent`, rejeita com `422 CATEGORY_INACTIVE_PARENT`; com `reactivateParent: true`, reativa o pai antes de reativar a subcategoria!
   - **Propagação Opcional de `dreClassification`:** Quando `dreClassification` de uma categoria pai muda e `input.propagateDreToChildren !== false`, atualiza automaticamente subcategorias cujo `dreClassification` ainda correspondia à classificação anterior do pai (preservando overrides manuais já customizados pelo usuário!).

3. **`reorderCategories` (`PUT /contexts/:contextId/categories/reorder`, `category:manage`):**
   - Recebe `{ items: [{ categoryId, sortOrder }] }` (validando que todos os IDs pertencem ao contexto) e atualiza `sort_order` em lote dentro da transação com registro de auditoria `CATEGORIES_REORDERED`.

### 4.3. Reorganização Hierárquica Atômica (`POST /contexts/:contextId/categories/:categoryId/reparent`)

```mermaid
flowchart TD
    Req["POST .../reparent { targetParentId: Uuid | null }"] --> Lock["Lock FOR UPDATE em categoryId e targetParentId"]
    Lock --> SysChk{"systemCode != null?"}
    SysChk -->|Sim| BlockSys["422 SYSTEM_CATEGORY_IMMUTABLE"]
    SysChk -->|Nao| Mode{"targetParentId?"}

    Mode -->|"null (Promover a raiz)"| Promo["Verifica unicidade raiz -> categories.parent_id = NULL -> Atualiza category_id=id, subcategory_id=NULL nas 6 tabelas + index_base_*"]
    Mode -->|"UUID P2 (Mover ou Rebaixar)"| ValP2["Valida P2 ativo, raiz (parentId=null), mesma nature, sem filhos no item se era raiz, unicidade sob P2"]
    ValP2 --> Move["Atualiza categories.parent_id = P2 PRIMEIRO (trigger 0007) -> Atualiza category_id=P2, subcategory_id=id nas 6 tabelas + index_base_*"]

    Promo --> Cascade["Se nature=INCOME -> RevenueIndexationCascadePort.recalculateForRevenueMutationInTx"]
    Move --> Cascade
```

- **Tabelas atualizadas atomicamente na mesma `TenantTransaction`:**
  1. `financial_entries` (`category_id`, `subcategory_id` e `index_base_category_id`, `index_base_subcategory_id`);
  2. `recurrence_rules` (`category_id`, `subcategory_id` e `index_base_category_id`, `index_base_subcategory_id`);
  3. `financial_commitments` (`category_id`, `subcategory_id`);
  4. `credit_card_purchases` (`category_id`, `subcategory_id`);
  5. `credit_card_invoice_items` (`category_id`, `subcategory_id`);
  6. `annual_budget_items` (`category_id`, `subcategory_id` e `index_base_category_id`, `index_base_subcategory_id`).
- Atualiza `categories.parent_id` **antes** dos updates nas tabelas indexadas para que o trigger `enforce_indexed_target_is_income()` (da migração `0007`) valide o novo pai com sucesso!
- Se `category.nature === "INCOME"`, dispara `RevenueIndexationCascadePort.recalculateForRevenueMutationInTx` para o escopo da categoria pai antiga e nova (mantendo consistentes despesas indexadas por categoria-pai!).
- Grava auditoria `CATEGORY_REPARENTED` com `beforeState: { parentId }`, `afterState: { parentId: targetParentId }` e contagem exata de registros atualizados por módulo.

### 4.4. Exclusão Segura (`DELETE /contexts/:contextId/categories/:categoryId`)

1. Exige permissão `category:manage` e adquire `SELECT ... FOR UPDATE` sobre `categoryId`.
2. Rejeita se `systemCode !== null` (`422 SYSTEM_CATEGORY_IMMUTABLE`).
3. Calcula uso real via `category-usage-queries.ts` dentro da transação (após lock da linha):
   - Se `childrenCount > 0`: bloqueia com `422 CATEGORY_HAS_LINKS` (`"Esta categoria possui N subcategorias. Exclua, mova ou mescle as subcategorias antes de excluí-la."`).
   - Se `totalLinksCount > 0`: bloqueia com `422 CATEGORY_HAS_LINKS` informando exatamente quantos vínculos existem e sugerindo **Inativar** ou **Mesclar / Substituir**.
4. Se `childrenCount === 0 && totalLinksCount === 0`: executa `DELETE FROM categories WHERE id = categoryId` e grava `CATEGORY_DELETED` em `audit_logs`.

### 4.5. Mesclagem / Substituição Atômica (`POST /contexts/:contextId/categories/:categoryId/merge`)

1. **Validações Iniciais (com `FOR UPDATE` em `source` e `target`):**
   - Ambos pertencem ao `(organizationId, contextId)` (`ANOMALOUS_RESOURCE_ACCESS` se não).
   - `source.id !== target.id` e `source.systemCode === null` (`RF-101`).
   - `target.isActive === true` e `target.nature === source.nature` (`422 CATEGORY_NATURE_MISMATCH` se diferentes).
   - **Tratamento de Subcategorias Filhas na Origem (`RF-099`):**
     - Conta filhas de `source`. Se `childrenCount > 0`:
       - Se `target.parentId !== null` (destino é subcategoria): bloqueia sempre (`422 CATEGORY_MAX_DEPTH_EXCEEDED`), orientando mover/mesclar as subcategorias primeiro para evitar 3º nível.
       - Se `target.parentId === null` e `input.childSubcategoriesPolicy !== "MOVE_TO_TARGET_PARENT"`: bloqueia com mensagem clara informando quantas subcategorias existem e permitindo confirmá-las movendo sob `target`.
       - Se `input.childSubcategoriesPolicy === "MOVE_TO_TARGET_PARENT"`: valida ausência de colisão de nomes sob `target`, move as subcategorias para `parent_id = target.id` e atualiza `category_id = target.id` onde `subcategory_id IN (childIds)` antes de migrar os itens diretos de `source`.
2. **Resolução do Par Destino & Política de Ciclos Fechados (`PD-02` Opção A):**
   - Calcula uniformemente o destino `(destCategoryId, destSubcategoryId)`: se `target.parentId === null`, `(target.id, null)`; se `target.parentId !== null`, `(target.parentId, target.id)`.
   - Identifica `closedCycles` (`annual_cycles` do contexto com `status = 'CLOSED'`, extraindo `closedCycleIds` e `closedCycleYears`). Considera vínculo em ciclo fechado: `financial_entries` em `closedCycleIds` ou `EXTRACT(YEAR FROM competence_date)::int IN closedCycleYears`, `annual_budget_items` em `closedCycleIds`, `credit_card_purchases` (`purchase_date`), `credit_card_invoice_items` (`occurred_date`) no ano fechado e `what_if_adjustments` ligados a `base_annual_cycle_id IN closedCycleIds`.
   - **`closedCyclesPolicy = "PRESERVE_CLOSED_AND_ARCHIVE_SOURCE"` (padrão):**
     - Migra para `(destCategoryId, destSubcategoryId)` (e `index_base_*`) todos os registros fora de `closedCycles` (incluindo `recurrence_rules`, `financial_commitments`, compras/itens de cartão de anos não fechados, orçamentos de ciclos abertos, `what_if_adjustments` de ciclos não fechados e indexações fora de ciclos fechados).
     - Se `preservedClosedCycleLinksCount > 0`, mantém esses vínculos históricos intactos na origem e **obriga arquivamento (`is_active = false`)** — se `input.afterMergeAction === "DELETE"`, rejeita (`422 CLOSED_CYCLE_MODIFICATION_DENIED` / orientação clara) informando que há registros preservados em ciclos fechados ou orientando `MIGRATE_ALL_WITH_OVERRIDE`. Se `preservedClosedCycleLinksCount === 0`, `afterMergeAction: "DELETE"` pode remover `source` sem violar FK.
   - **`closedCyclesPolicy = "MIGRATE_ALL_WITH_OVERRIDE"`:**
     - Para cada ano de ciclo fechado impactado na origem, invoca `ClosedCycleGuard.assertPeriodWritable(tx, { contextId, competenceDate: `${year}-01-01`, overrideReason, ... })` (exige `cycle:override_closed` + justificativa >= 5 chars, marca `has_post_close_adjustments = true` e grava `CLOSED_CYCLE_INTERVENTION` em `audit_logs`), migra **100%** dos vínculos em todas as 8 fontes (sem deixar nenhuma FK pendente) e executa `afterMergeAction` (`"ARCHIVE"` ou `"DELETE"`).
3. **Propagação para Indexação (`TASK-007`) & Auditoria:**
   - Se `source.nature === "INCOME"`, coleta os `yearMonth` de entradas `INCOME` afetadas e chama `RevenueIndexationCascadePort.recalculateForRevenueMutationInTx` para ambos os escopos `(source)` e `(target)`.
   - Grava `CATEGORY_MERGED` em `audit_logs` registrando `sourceId`, `sourceName`, `targetId`, `targetName`, `closedCyclesPolicy`, `afterMergeAction` e o mapa exato de quantidades migradas por módulo (`migratedCounts`).

### 4.6. Herança e Detalhamento Fino de Classificação DRE em Subcategorias (`ReportingService`)

- Em [reporting-service.ts](file:///home/capgestec/projetos/Controle_Financeiro/apps/api/src/modules/reporting/application/reporting-service.ts) (`loadNormalizedDreSourcesInTx` e agregadores do Dashboard/YoY):
  - Substituir `cat?.dreClassification` por **`sub?.dreClassification ?? cat?.dreClassification`** em lançamentos (`financialEntries`) e itens de fatura (`creditCardInvoiceItems`).
  - Isso garante que uma subcategoria que herdou ou ajustou sua classificação DRE (ex.: `Moradia` = `OPERATIONAL_FIXED`, subcategoria `Manutenção` = `OPERATIONAL_VARIABLE` no `Cenário 09`) seja alocada na linha exata do DRE sem quebrar o agrupamento visual!

---

## 5. Contratos Zod e Rotas HTTP (`/api/v1`)

### 5.1. Extensões de Contratos (`packages/contracts/src/organization.ts` e `common/errors.ts`)

```ts
export const CategoryColorTokenSchema = z.enum([
  "slate", "cobalt", "teal", "emerald", "olive",
  "amber", "terracotta", "rose", "plum", "graphite",
]);

export const CategoryIconNameSchema = z.enum([
  "home", "utensils", "car", "heart-pulse", "graduation-cap",
  "zap", "gamepad-2", "briefcase", "shopping-bag", "wallet",
  "landmark", "piggy-bank", "plane", "paw-print", "wrench",
  "repeat", "receipt", "tag", "percent", "shield-check",
]);

export const CategoryUsageBreakdownDtoSchema = z.object({
  directLinksCount: z.number().int().nonnegative(),
  totalLinksCount: z.number().int().nonnegative(),
  childrenCount: z.number().int().nonnegative(),
  activeChildrenCount: z.number().int().nonnegative(),
  closedCycleLinksCount: z.number().int().nonnegative(),
  entriesCount: z.number().int().nonnegative(),
  recurrencesCount: z.number().int().nonnegative(),
  commitmentsCount: z.number().int().nonnegative(),
  cardPurchasesCount: z.number().int().nonnegative(),
  cardInvoiceItemsCount: z.number().int().nonnegative(),
  budgetsCount: z.number().int().nonnegative(),
  simulationsCount: z.number().int().nonnegative(),
  indexedReferencesCount: z.number().int().nonnegative(),
});
```

- `CategoryDtoSchema` adiciona `colorToken: CategoryColorTokenSchema.nullable()`, `iconName: CategoryIconNameSchema.nullable()`, `sortOrder: z.number().int().nonnegative()`, `usageCounts?: CategoryUsageBreakdownDto`.
- `ListCategoriesQuerySchema` adiciona `includeUsageCounts: z.preprocess((v) => (v === "false" ? false : v === "true" ? true : v), z.boolean()).optional().default(true)` (evitando `z.coerce.boolean()` pois em JS `Boolean("false") === true`).
- `UpdateCategoryRequestSchema` adiciona `colorToken`, `iconName`, `sortOrder`, `cascadeInactive?: boolean`, `reactivateParent?: boolean`, `propagateDreToChildren?: boolean`.

### 5.2. Novos Endpoints em `organization.routes.ts`

| Método e Rota | Permissão | Payload Request | Resposta `2xx` e Regras |
| :--- | :--- | :--- | :--- |
| `GET /contexts/:contextId/categories` | `category:read` | `?nature=&includeInactive=false&includeUsageCounts=true` | `200`: `CategoryDto[]` com `colorToken`, `iconName`, `sortOrder` e `usageCounts`. |
| `POST /contexts/:contextId/categories` | `category:manage` | `{ name, nature, parentId?, dreClassification?, colorToken?, iconName?, sortOrder? }` | `201`: `CategoryDto` (subcategoria herda `dreClassification` do pai se omitida). |
| `PATCH /contexts/:contextId/categories/:categoryId` | `category:manage` | `{ name?, dreClassification?, colorToken?, iconName?, sortOrder?, isActive?, cascadeInactive?, reactivateParent?, propagateDreToChildren? }` | `200`: `CategoryDto` (protege `systemCode` e exige confirmação para inativar pai com filhas ativas). |
| `PUT /contexts/:contextId/categories/reorder` | `category:manage` | `{ items: [{ categoryId, sortOrder }] }` | `200`: `{ updatedCount }`. |
| `POST /contexts/:contextId/categories/:categoryId/reparent` | `category:manage` | `{ targetParentId: Uuid \| null }` | `200`: `{ category: CategoryDto, migratedCounts, closedCycleLinksUpdatedCount }` (2 níveis + mesma natureza + cascata indexada). |
| `DELETE /contexts/:contextId/categories/:categoryId` | `category:manage` | — | `204` somente quando `systemCode IS NULL`, `childrenCount = 0` e `totalLinksCount = 0`; senão `422 CATEGORY_HAS_LINKS`. |
| `POST /contexts/:contextId/categories/:categoryId/merge` | `category:manage` (+ `cycle:override_closed` se override) | `{ targetCategoryId, afterMergeAction: "ARCHIVE" \| "DELETE", closedCyclesPolicy?, closedCycleOverrideReason?, childSubcategoriesPolicy? }` | `200`: `{ mergedIntoCategoryId, sourceOutcome: "ARCHIVED" \| "DELETED", preservedClosedCycleLinksCount, migratedCounts }`. |

---

## 6. Segurança, Frontend Compartilhado e Linguagem Humana

1. **Segurança & Anti-IDOR (`RNF-061`, Cenário 10):**
   - Todas as rotas operam dentro de `UnitOfWork.withTenant` (PostgreSQL 18 RLS fail-closed), checam `category:read` / `category:manage` no `contextId` e registram `ANOMALOUS_RESOURCE_ACCESS` via `AuditService.recordSecurityEvent` se `categoryId`, `targetParentId` ou `targetCategoryId` não pertencerem ao tenant/contexto.
2. **Linguagem 100% Humana (`RF-103` / `humanizeError.ts`):**
   - Novos `ErrorCode` (`CATEGORY_HAS_LINKS`, `CATEGORY_MAX_DEPTH_EXCEEDED`, `CATEGORY_NATURE_MISMATCH`, `CATEGORY_INACTIVE_PARENT`) traduzidos em português humano claro, exibindo contagens reais sem enums crus ou UUIDs.
3. **Diretriz para Interface Web (`PD-01`, `PD-04`, `DESIGN_PROPOSAL`):**
   - Novo item direto **"Categorias & Subcategorias"** (`/settings/categories`) na seção *Governança* de `AppShell.tsx` (enquanto `"Contextos Financeiros"` permanece em `/settings/contexts`).
   - Componente reutilizável **`CategorySubcategorySelector`** (`apps/web/src/shared/ui/CategorySubcategorySelector.tsx`) integrado a `QuickEntryDrawer`, `CardPurchaseDrawer`, `RecurrenceRuleDrawer` e `CommitmentDrawer`, mantendo o botão discreto **`+ Nova`** tanto em Categoria quanto em Subcategoria (visível mesmo com 0 subcategorias quando o usuário tem `category:manage`) sem perder qualquer campo preenchido (`RNF-066`).

---

## 7. Plano de Implementação e Gate de Verificação

1. **Fase 9A — Migração `0008`, Contratos Zod, `OrganizationModuleService`, `ReportingService` DRE e Testes de Integração:**
   - Aplicar `0008_categories_management_stage9.sql`, atualizar `packages/contracts`, implementar todas as operações em `OrganizationModuleService` (`category-usage-queries.ts` + `reparent` + `delete` + `merge` + `reorder` + herança DRE) e ajuste de `sub?.dreClassification ?? cat?.dreClassification` no `ReportingService`.
   - **Gate:** Suíte de integração PostgreSQL cobrindo **todos os 10 Cenários Gherkin** de [TASK-008-requirements.md](file:///home/capgestec/projetos/Controle_Financeiro/docs/product/TASK-008-requirements.md) (2 níveis no trigger SQL, proteções de sistema, exclusão com 0 vs N vínculos, inativação em cascata, reparent atômico com indexação de receita, merge preservando ciclo fechado vs override auditado, unicidade case-insensitive, DRE por subcategoria e anti-IDOR).
2. **Fase 9B — Design Visual (`docs/ui/TASK-008-design.md`) e Interface React (`apps/web`):**
   - Implementar `CategoriesPage`, navegação lateral separada e `CategorySubcategorySelector` nos 4 drawers operacionais com testes automatizados Vitest/Testing Library (`Cenário 01`, `02`, `05`, `06`, `08`).

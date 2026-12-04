-- ============================================================================
-- Stage 9: Gestão Completa de Categorias e Subcategorias (TASK-008)
-- ADR-032 a ADR-035
-- ============================================================================

-- 1. Colunas visuais e de ordenação em categories (PD-05)
ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS color_token TEXT,
  ADD COLUMN IF NOT EXISTS icon_name TEXT,
  ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0;

ALTER TABLE categories
  DROP CONSTRAINT IF EXISTS categories_no_self_parent_chk,
  DROP CONSTRAINT IF EXISTS categories_sort_order_nonneg_chk,
  DROP CONSTRAINT IF EXISTS categories_color_token_chk,
  DROP CONSTRAINT IF EXISTS categories_icon_name_chk;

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

-- 2. Trigger estrutural: máximo 2 níveis, mesma natureza, pai ativo e proteção de sistema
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

  IF TG_OP = 'UPDATE' AND NEW.nature IS DISTINCT FROM OLD.nature THEN
    IF EXISTS (
      SELECT 1 FROM categories ch
      WHERE ch.parent_id = NEW.id
        AND ch.organization_id = NEW.organization_id
        AND ch.context_id = NEW.context_id
    ) THEN
      RAISE EXCEPTION 'Root category with child subcategories cannot change nature' USING ERRCODE = '23514';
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

-- 3. Índices compostos para listagem hierárquica e contagem de vínculos em lote (RNF-064)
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

CREATE INDEX IF NOT EXISTS budget_items_ctx_cat_sub_idx
  ON annual_budget_items (organization_id, context_id, category_id, subcategory_id);

CREATE INDEX IF NOT EXISTS what_if_adj_ctx_cat_idx
  ON what_if_adjustments (organization_id, context_id, target_category_id)
  WHERE target_category_id IS NOT NULL;

-- ============================================================================
-- Migration 0007: TASK-007 Despesas Variáveis Indexadas a Percentual sobre Receita
-- PostgreSQL 18+ RLS Fail-Closed
-- ============================================================================

-- 1. Extensão em recurrence_rules (PD-01, PD-05, RNF-057, RNF-058)
ALTER TABLE recurrence_rules
  ADD COLUMN IF NOT EXISTS amount_mode TEXT NOT NULL DEFAULT 'FIXED',
  ADD COLUMN IF NOT EXISTS index_percentage_bps INT,
  ADD COLUMN IF NOT EXISTS index_target_type TEXT,
  ADD COLUMN IF NOT EXISTS index_base_recurrence_rule_id UUID,
  ADD COLUMN IF NOT EXISTS index_base_category_id UUID,
  ADD COLUMN IF NOT EXISTS index_base_subcategory_id UUID;

ALTER TABLE recurrence_rules
  ADD CONSTRAINT rec_amount_mode_chk CHECK (amount_mode IN ('FIXED', 'PERCENTAGE_OF_REVENUE')),
  ADD CONSTRAINT rec_only_expense_indexed_chk CHECK (entry_kind = 'EXPENSE' OR amount_mode = 'FIXED'),
  ADD CONSTRAINT rec_index_bps_chk CHECK (index_percentage_bps IS NULL OR index_percentage_bps BETWEEN 1 AND 10000),
  ADD CONSTRAINT rec_index_target_type_chk CHECK (index_target_type IS NULL OR index_target_type IN ('RECURRENCE_RULE', 'CATEGORY')),
  ADD CONSTRAINT rec_index_no_self_ref_chk CHECK (index_base_recurrence_rule_id IS NULL OR index_base_recurrence_rule_id <> id),
  ADD CONSTRAINT rec_index_mode_consistency_chk CHECK (
    (
      amount_mode = 'FIXED'
      AND index_percentage_bps IS NULL
      AND index_target_type IS NULL
      AND index_base_recurrence_rule_id IS NULL
      AND index_base_category_id IS NULL
      AND index_base_subcategory_id IS NULL
    )
    OR (
      amount_mode = 'PERCENTAGE_OF_REVENUE'
      AND index_percentage_bps BETWEEN 1 AND 10000
      AND (
        (index_target_type = 'RECURRENCE_RULE' AND index_base_recurrence_rule_id IS NOT NULL AND index_base_category_id IS NULL AND index_base_subcategory_id IS NULL)
        OR (index_target_type = 'CATEGORY' AND index_base_category_id IS NOT NULL AND index_base_recurrence_rule_id IS NULL)
      )
    )
  ),
  ADD CONSTRAINT rec_index_base_rule_ctx_fk FOREIGN KEY (index_base_recurrence_rule_id, organization_id, context_id)
    REFERENCES recurrence_rules(id, organization_id, context_id),
  ADD CONSTRAINT rec_index_base_cat_ctx_fk FOREIGN KEY (index_base_category_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id),
  ADD CONSTRAINT rec_index_base_subcat_ctx_fk FOREIGN KEY (index_base_subcategory_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id);

-- 2. Extensão em financial_entries (PD-01, RNF-057, RNF-058)
ALTER TABLE financial_entries
  ADD COLUMN IF NOT EXISTS amount_mode TEXT NOT NULL DEFAULT 'FIXED',
  ADD COLUMN IF NOT EXISTS index_percentage_bps INT,
  ADD COLUMN IF NOT EXISTS index_target_type TEXT,
  ADD COLUMN IF NOT EXISTS index_base_entry_id UUID,
  ADD COLUMN IF NOT EXISTS index_base_recurrence_rule_id UUID,
  ADD COLUMN IF NOT EXISTS index_base_category_id UUID,
  ADD COLUMN IF NOT EXISTS index_base_subcategory_id UUID,
  ADD COLUMN IF NOT EXISTS last_computed_base_minor BIGINT,
  ADD COLUMN IF NOT EXISTS last_computed_at TIMESTAMPTZ;

ALTER TABLE financial_entries
  ADD CONSTRAINT entries_amount_mode_chk CHECK (amount_mode IN ('FIXED', 'PERCENTAGE_OF_REVENUE')),
  ADD CONSTRAINT entries_only_expense_indexed_chk CHECK (entry_kind = 'EXPENSE' OR amount_mode = 'FIXED'),
  ADD CONSTRAINT entries_index_bps_chk CHECK (index_percentage_bps IS NULL OR index_percentage_bps BETWEEN 1 AND 10000),
  ADD CONSTRAINT entries_index_target_type_chk CHECK (index_target_type IS NULL OR index_target_type IN ('ENTRY', 'RECURRENCE_RULE', 'CATEGORY')),
  ADD CONSTRAINT entries_index_no_self_ref_chk CHECK (index_base_entry_id IS NULL OR index_base_entry_id <> id),
  ADD CONSTRAINT entries_last_base_nonneg_chk CHECK (last_computed_base_minor IS NULL OR last_computed_base_minor >= 0),
  ADD CONSTRAINT entries_index_mode_consistency_chk CHECK (
    (
      amount_mode = 'FIXED'
      AND index_percentage_bps IS NULL
      AND index_target_type IS NULL
      AND index_base_entry_id IS NULL
      AND index_base_recurrence_rule_id IS NULL
      AND index_base_category_id IS NULL
      AND index_base_subcategory_id IS NULL
    )
    OR (
      amount_mode = 'PERCENTAGE_OF_REVENUE'
      AND index_percentage_bps BETWEEN 1 AND 10000
      AND (
        (index_target_type = 'ENTRY' AND index_base_entry_id IS NOT NULL AND index_base_recurrence_rule_id IS NULL AND index_base_category_id IS NULL AND index_base_subcategory_id IS NULL)
        OR (index_target_type = 'RECURRENCE_RULE' AND index_base_recurrence_rule_id IS NOT NULL AND index_base_entry_id IS NULL AND index_base_category_id IS NULL AND index_base_subcategory_id IS NULL)
        OR (index_target_type = 'CATEGORY' AND index_base_category_id IS NOT NULL AND index_base_entry_id IS NULL AND index_base_recurrence_rule_id IS NULL)
      )
    )
  ),
  ADD CONSTRAINT entries_index_base_entry_ctx_fk FOREIGN KEY (index_base_entry_id, organization_id, context_id)
    REFERENCES financial_entries(id, organization_id, context_id),
  ADD CONSTRAINT entries_index_base_rule_ctx_fk FOREIGN KEY (index_base_recurrence_rule_id, organization_id, context_id)
    REFERENCES recurrence_rules(id, organization_id, context_id),
  ADD CONSTRAINT entries_index_base_cat_ctx_fk FOREIGN KEY (index_base_category_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id),
  ADD CONSTRAINT entries_index_base_subcat_ctx_fk FOREIGN KEY (index_base_subcategory_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id);

-- Índices para recálculo em cascata < 400ms (RNF-059)
CREATE INDEX IF NOT EXISTS entries_idx_base_entry_idx
  ON financial_entries (organization_id, context_id, index_base_entry_id)
  WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status <> 'CANCELLED';

CREATE INDEX IF NOT EXISTS entries_idx_base_rule_comp_idx
  ON financial_entries (organization_id, context_id, index_base_recurrence_rule_id, competence_date)
  WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status <> 'CANCELLED';

CREATE INDEX IF NOT EXISTS entries_idx_base_cat_comp_idx
  ON financial_entries (organization_id, context_id, index_base_category_id, competence_date)
  WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status <> 'CANCELLED';

-- 3. Trigger Estrutural Anti-Ciclo e Validação INCOME no Banco (RNF-058)
CREATE OR REPLACE FUNCTION enforce_indexed_target_is_income() RETURNS trigger AS $$
DECLARE
  v_entry_kind TEXT;
  v_cat_nature TEXT;
  v_subcat_nature TEXT;
  v_subcat_parent UUID;
BEGIN
  IF NEW.amount_mode <> 'PERCENTAGE_OF_REVENUE' THEN
    RETURN NEW;
  END IF;

  IF NEW.entry_kind <> 'EXPENSE' THEN
    RAISE EXCEPTION 'Only EXPENSE items can be indexed to revenue' USING ERRCODE = '23514';
  END IF;

  IF NEW.index_target_type = 'ENTRY' THEN
    SELECT entry_kind INTO v_entry_kind
    FROM financial_entries
    WHERE id = NEW.index_base_entry_id
      AND organization_id = NEW.organization_id
      AND context_id = NEW.context_id;
    IF v_entry_kind IS DISTINCT FROM 'INCOME' THEN
      RAISE EXCEPTION 'Indexed expense base entry must be INCOME in the same context' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.index_target_type = 'RECURRENCE_RULE' THEN
    SELECT entry_kind INTO v_entry_kind
    FROM recurrence_rules
    WHERE id = NEW.index_base_recurrence_rule_id
      AND organization_id = NEW.organization_id
      AND context_id = NEW.context_id;
    IF v_entry_kind IS DISTINCT FROM 'INCOME' THEN
      RAISE EXCEPTION 'Indexed expense base recurrence rule must be INCOME in the same context' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.index_target_type = 'CATEGORY' THEN
    SELECT nature INTO v_cat_nature
    FROM categories
    WHERE id = NEW.index_base_category_id
      AND organization_id = NEW.organization_id
      AND context_id = NEW.context_id;
    IF v_cat_nature IS DISTINCT FROM 'INCOME' THEN
      RAISE EXCEPTION 'Indexed expense base category must have INCOME nature' USING ERRCODE = '23514';
    END IF;

    IF NEW.index_base_subcategory_id IS NOT NULL THEN
      SELECT nature, parent_id INTO v_subcat_nature, v_subcat_parent
      FROM categories
      WHERE id = NEW.index_base_subcategory_id
        AND organization_id = NEW.organization_id
        AND context_id = NEW.context_id;
      IF v_subcat_nature IS DISTINCT FROM 'INCOME' OR v_subcat_parent IS DISTINCT FROM NEW.index_base_category_id THEN
        RAISE EXCEPTION 'Indexed expense base subcategory must belong to parent INCOME category' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_recurrence_rules_indexed_income ON recurrence_rules;
CREATE TRIGGER trg_recurrence_rules_indexed_income
  BEFORE INSERT OR UPDATE ON recurrence_rules
  FOR EACH ROW EXECUTE FUNCTION enforce_indexed_target_is_income();

DROP TRIGGER IF EXISTS trg_financial_entries_indexed_income ON financial_entries;
CREATE TRIGGER trg_financial_entries_indexed_income
  BEFORE INSERT OR UPDATE ON financial_entries
  FOR EACH ROW EXECUTE FUNCTION enforce_indexed_target_is_income();

-- 4. Extensão em annual_budget_items (Preservação da Regra Percentual nos Ciclos Anuais — RF-090.4)
ALTER TABLE annual_budget_items
  ADD COLUMN IF NOT EXISTS amount_mode TEXT NOT NULL DEFAULT 'FIXED'
    CHECK (amount_mode IN ('FIXED', 'PERCENTAGE_OF_REVENUE')),
  ADD COLUMN IF NOT EXISTS index_percentage_bps INT
    CHECK (index_percentage_bps IS NULL OR index_percentage_bps BETWEEN 1 AND 10000),
  ADD COLUMN IF NOT EXISTS index_target_type TEXT
    CHECK (index_target_type IS NULL OR index_target_type IN ('RECURRENCE_RULE', 'CATEGORY')),
  ADD COLUMN IF NOT EXISTS index_base_recurrence_rule_id UUID,
  ADD COLUMN IF NOT EXISTS index_base_category_id UUID,
  ADD COLUMN IF NOT EXISTS index_base_subcategory_id UUID,
  ADD CONSTRAINT abi_index_base_rule_ctx_fk FOREIGN KEY (index_base_recurrence_rule_id, organization_id, context_id)
    REFERENCES recurrence_rules(id, organization_id, context_id),
  ADD CONSTRAINT abi_index_base_cat_ctx_fk FOREIGN KEY (index_base_category_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id),
  ADD CONSTRAINT abi_index_base_subcat_ctx_fk FOREIGN KEY (index_base_subcategory_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id);

-- 5. Tabela indexed_expense_divergences sob PostgreSQL 18 RLS Fail-Closed (PD-03, RF-088)
CREATE TABLE IF NOT EXISTS indexed_expense_divergences (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  expense_entry_id UUID NOT NULL,
  trigger_entry_id UUID,
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  percentage_bps INT NOT NULL CHECK (percentage_bps BETWEEN 1 AND 10000),
  computed_base_minor BIGINT NOT NULL CHECK (computed_base_minor >= 0),
  paid_amount_minor BIGINT NOT NULL CHECK (paid_amount_minor >= 0),
  previous_planned_amount_minor BIGINT NOT NULL CHECK (previous_planned_amount_minor >= 0),
  theoretical_amount_minor BIGINT NOT NULL CHECK (theoretical_amount_minor >= 0),
  difference_minor BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'COMPLEMENT_CREATED', 'DISMISSED', 'AUTO_RESOLVED')),
  complementary_entry_id UUID,
  resolution_notes TEXT,
  resolved_by_user_id UUID REFERENCES users(id),
  resolved_at TIMESTAMPTZ,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id),
  FOREIGN KEY (expense_entry_id, organization_id, context_id)
    REFERENCES financial_entries(id, organization_id, context_id) ON DELETE CASCADE,
  FOREIGN KEY (trigger_entry_id, organization_id, context_id)
    REFERENCES financial_entries(id, organization_id, context_id),
  FOREIGN KEY (complementary_entry_id, organization_id, context_id)
    REFERENCES financial_entries(id, organization_id, context_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_exp_div_open_entry_uq
  ON indexed_expense_divergences (organization_id, expense_entry_id)
  WHERE status = 'OPEN';

CREATE INDEX IF NOT EXISTS idx_exp_div_ctx_status_idx
  ON indexed_expense_divergences (organization_id, context_id, status, detected_at DESC);

ALTER TABLE indexed_expense_divergences ENABLE ROW LEVEL SECURITY;
ALTER TABLE indexed_expense_divergences FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON indexed_expense_divergences
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

GRANT SELECT, INSERT, UPDATE ON indexed_expense_divergences TO finance_app;
REVOKE DELETE ON indexed_expense_divergences FROM finance_app;

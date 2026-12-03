-- ============================================================================
-- Stage 6: Inteligência Financeira (DRE, Fluxo de Caixa, YoY, Consolidador)
-- ADR-020 a ADR-023
-- ============================================================================

-- 1. Classificação gerencial opcional de DRE em categories (PD-01 / ADR-020)
ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS dre_classification TEXT;

ALTER TABLE categories
  ADD CONSTRAINT categories_dre_class_chk CHECK (
    dre_classification IS NULL
    OR dre_classification IN (
      'GROSS_REVENUE',
      'REVENUE_DEDUCTION',
      'FINANCIAL_INCOME',
      'OPERATIONAL_FIXED',
      'OPERATIONAL_VARIABLE',
      'FINANCIAL_EXPENSE'
    )
  ),
  ADD CONSTRAINT categories_dre_nature_chk CHECK (
    dre_classification IS NULL
    OR (nature = 'INCOME' AND dre_classification IN ('GROSS_REVENUE', 'FINANCIAL_INCOME'))
    OR (nature = 'EXPENSE' AND dre_classification IN ('REVENUE_DEDUCTION', 'OPERATIONAL_FIXED', 'OPERATIONAL_VARIABLE', 'FINANCIAL_EXPENSE'))
  );

-- Backfill inteligente não-destrutivo em categorias existentes
UPDATE categories
SET dre_classification = CASE
  WHEN nature = 'INCOME' AND lower(name) LIKE '%rendimento%' THEN 'FINANCIAL_INCOME'
  WHEN nature = 'INCOME' THEN 'GROSS_REVENUE'
  WHEN system_code = 'CREDIT_CARD_CHARGES' THEN 'FINANCIAL_EXPENSE'
  WHEN nature = 'EXPENSE' AND lower(name) IN ('moradia') THEN 'OPERATIONAL_FIXED'
  ELSE 'OPERATIONAL_VARIABLE'
END
WHERE dre_classification IS NULL;

-- 2. Centros de Custo opcionais por contexto financeiro (PD-02 / ADR-020)
CREATE TABLE cost_centers (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  name TEXT NOT NULL,
  code TEXT,
  description TEXT,
  monthly_budget_limit_minor BIGINT CHECK (monthly_budget_limit_minor IS NULL OR monthly_budget_limit_minor >= 0),
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id)
);

CREATE UNIQUE INDEX cc_org_ctx_name_uq
  ON cost_centers (organization_id, context_id, lower(name));

CREATE INDEX cc_ctx_active_idx
  ON cost_centers (organization_id, context_id, is_active);

-- 3. Coluna opcional cost_center_id nas entidades financeiras (FK composta intra-contexto)
ALTER TABLE financial_entries
  ADD COLUMN IF NOT EXISTS cost_center_id UUID,
  ADD CONSTRAINT entries_cost_center_fk
    FOREIGN KEY (cost_center_id, organization_id, context_id)
    REFERENCES cost_centers(id, organization_id, context_id);

ALTER TABLE recurrence_rules
  ADD COLUMN IF NOT EXISTS cost_center_id UUID,
  ADD CONSTRAINT recurrences_cost_center_fk
    FOREIGN KEY (cost_center_id, organization_id, context_id)
    REFERENCES cost_centers(id, organization_id, context_id);

ALTER TABLE financial_commitments
  ADD COLUMN IF NOT EXISTS cost_center_id UUID,
  ADD CONSTRAINT commitments_cost_center_fk
    FOREIGN KEY (cost_center_id, organization_id, context_id)
    REFERENCES cost_centers(id, organization_id, context_id);

ALTER TABLE credit_card_purchases
  ADD COLUMN IF NOT EXISTS cost_center_id UUID,
  ADD CONSTRAINT cc_purchases_cost_center_fk
    FOREIGN KEY (cost_center_id, organization_id, context_id)
    REFERENCES cost_centers(id, organization_id, context_id);

ALTER TABLE credit_card_invoice_items
  ADD COLUMN IF NOT EXISTS cost_center_id UUID,
  ADD CONSTRAINT cc_items_cost_center_fk
    FOREIGN KEY (cost_center_id, organization_id, context_id)
    REFERENCES cost_centers(id, organization_id, context_id);

-- 4. Índices analíticos dedicados (RNF-045)
CREATE INDEX entries_ctx_cost_comp_idx
  ON financial_entries (organization_id, context_id, competence_date, status)
  WHERE status <> 'CANCELLED';

CREATE INDEX ledger_ctx_date_idx
  ON ledger_movements (organization_id, context_id, movement_date);

CREATE INDEX cc_items_dre_idx
  ON credit_card_invoice_items (organization_id, context_id, dre_eligible, status, invoice_id);

-- 5. RLS Fail-Closed e Grants finance_app em cost_centers (RNF-040)
ALTER TABLE cost_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE cost_centers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON cost_centers
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON cost_centers TO finance_app;

-- TASK-002: Stage 3 Planning Migration (Recurrences, Annual Cycles, Budget Review, Commitments, What-If Simulations + RLS)
-- PostgreSQL 18+

-- 1. Regras de Recorrência
CREATE TABLE recurrence_rules (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  description TEXT NOT NULL,
  entry_kind TEXT NOT NULL CHECK (entry_kind IN ('INCOME', 'EXPENSE', 'PLANNED_RESERVE')),
  account_nature TEXT NOT NULL CHECK (account_nature IN ('CONTINUOUS_VARIABLE', 'FIXED_CONTRACT', 'ANNUAL_PERIODIC', 'SEASONAL')),
  default_amount_minor BIGINT NOT NULL CHECK (default_amount_minor >= 0),
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  frequency TEXT NOT NULL CHECK (frequency IN ('DAILY', 'WEEKLY', 'BIWEEKLY_14D', 'SEMI_MONTHLY', 'MONTHLY', 'BIMONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL', 'CUSTOM')),
  custom_interval_unit TEXT CHECK (custom_interval_unit IS NULL OR custom_interval_unit IN ('DAY', 'WEEK', 'MONTH')),
  custom_interval_value INT CHECK (custom_interval_value IS NULL OR custom_interval_value >= 1),
  nominal_day SMALLINT CHECK (nominal_day IS NULL OR nominal_day BETWEEN 1 AND 31),
  semi_monthly_second_day SMALLINT CHECK (semi_monthly_second_day IS NULL OR semi_monthly_second_day BETWEEN 1 AND 31),
  weekday SMALLINT CHECK (weekday IS NULL OR weekday BETWEEN 0 AND 6),
  short_month_policy TEXT NOT NULL DEFAULT 'LAST_CALENDAR_DAY' CHECK (short_month_policy IN ('LAST_CALENDAR_DAY', 'LAST_BUSINESS_DAY')),
  weekend_policy TEXT NOT NULL DEFAULT 'KEEP' CHECK (weekend_policy IN ('KEEP', 'PREVIOUS_FRIDAY', 'NEXT_MONDAY')),
  start_date DATE NOT NULL,
  end_date DATE,
  paused_at TIMESTAMPTZ,
  ended_at DATE,
  expected_account_id UUID,
  category_id UUID,
  subcategory_id UUID,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'ENDED')),
  deviation_dismissed_until DATE,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id),
  FOREIGN KEY (expected_account_id, organization_id, context_id)
    REFERENCES financial_accounts(id, organization_id, context_id),
  FOREIGN KEY (category_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id),
  FOREIGN KEY (subcategory_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id),
  CHECK (entry_kind = 'PLANNED_RESERVE' OR category_id IS NOT NULL),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX rec_ctx_status_idx ON recurrence_rules (organization_id, context_id, status);

-- 2. Ciclos Financeiros Anuais
CREATE TABLE annual_cycles (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  year INT NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'PLANNING' CHECK (status IN ('PLANNING', 'ACTIVE', 'CLOSED')),
  closed_at TIMESTAMPTZ,
  closed_by_user_id UUID REFERENCES users(id),
  closure_snapshot JSONB,
  has_post_close_adjustments BOOLEAN NOT NULL DEFAULT false,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, context_id, year),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id),
  CHECK (end_date >= start_date)
);

-- 3. Compromissos Financeiros Limitados
CREATE TABLE financial_commitments (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  name TEXT NOT NULL,
  commitment_type TEXT NOT NULL CHECK (commitment_type IN ('FINANCING', 'LOAN', 'CONSORTIUM', 'CONTRACT', 'INSURANCE', 'DIRECT_INSTALLMENT')),
  direction TEXT NOT NULL CHECK (direction IN ('PAYABLE', 'RECEIVABLE')),
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  total_amount_minor BIGINT NOT NULL CHECK (total_amount_minor > 0),
  installments_count INT NOT NULL CHECK (installments_count BETWEEN 1 AND 600),
  default_installment_minor BIGINT NOT NULL CHECK (default_installment_minor > 0),
  frequency TEXT NOT NULL CHECK (frequency IN ('DAILY', 'WEEKLY', 'BIWEEKLY_14D', 'SEMI_MONTHLY', 'MONTHLY', 'BIMONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL', 'CUSTOM')),
  custom_interval_unit TEXT CHECK (custom_interval_unit IS NULL OR custom_interval_unit IN ('DAY', 'WEEK', 'MONTH')),
  custom_interval_value INT CHECK (custom_interval_value IS NULL OR custom_interval_value >= 1),
  nominal_day SMALLINT NOT NULL CHECK (nominal_day BETWEEN 1 AND 31),
  short_month_policy TEXT NOT NULL DEFAULT 'LAST_CALENDAR_DAY' CHECK (short_month_policy IN ('LAST_CALENDAR_DAY', 'LAST_BUSINESS_DAY')),
  weekend_policy TEXT NOT NULL DEFAULT 'KEEP' CHECK (weekend_policy IN ('KEEP', 'PREVIOUS_FRIDAY', 'NEXT_MONDAY')),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  expected_account_id UUID,
  category_id UUID NOT NULL,
  subcategory_id UUID,
  schedule_version INT NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SETTLED', 'RENEGOTIATED', 'CANCELLED')),
  notes TEXT,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id),
  FOREIGN KEY (expected_account_id, organization_id, context_id)
    REFERENCES financial_accounts(id, organization_id, context_id),
  FOREIGN KEY (category_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id),
  FOREIGN KEY (subcategory_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id)
);

CREATE INDEX comm_ctx_status_idx ON financial_commitments (organization_id, context_id, status);

-- 4. Itens Orçamentários e Revisão Anual
CREATE TABLE annual_budget_items (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  annual_cycle_id UUID NOT NULL,
  item_kind TEXT NOT NULL CHECK (item_kind IN ('INCOME', 'EXPENSE', 'PLANNED_RESERVE')),
  source_type TEXT NOT NULL CHECK (source_type IN ('RECURRENCE_SUGGESTION', 'COMMITMENT_CARRYOVER', 'MANUAL_BUDGET', 'PLANNED_RESERVE')),
  recurrence_rule_id UUID,
  commitment_id UUID,
  category_id UUID,
  subcategory_id UUID,
  label TEXT NOT NULL,
  account_nature TEXT NOT NULL CHECK (account_nature IN ('CONTINUOUS_VARIABLE', 'FIXED_CONTRACT', 'ANNUAL_PERIODIC', 'SEASONAL', 'NO_HISTORY', 'LIMITED_COMMITMENT')),
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  previous_cycle_projected_minor BIGINT NOT NULL DEFAULT 0,
  previous_cycle_realized_minor BIGINT NOT NULL DEFAULT 0,
  previous_cycle_monthly_avg_minor BIGINT NOT NULL DEFAULT 0,
  previous_cycle_occurrences_count INT NOT NULL DEFAULT 0,
  suggestion_reason_code TEXT NOT NULL,
  suggestion_explanation TEXT NOT NULL,
  adjustment_justification TEXT,
  review_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (review_status IN ('PENDING_REVIEW', 'ACCEPTED', 'ADJUSTED', 'EXCLUDED', 'MANUAL')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (annual_cycle_id, organization_id, context_id)
    REFERENCES annual_cycles(id, organization_id, context_id) ON DELETE CASCADE,
  FOREIGN KEY (recurrence_rule_id, organization_id, context_id)
    REFERENCES recurrence_rules(id, organization_id, context_id),
  FOREIGN KEY (commitment_id, organization_id, context_id)
    REFERENCES financial_commitments(id, organization_id, context_id),
  FOREIGN KEY (category_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id),
  FOREIGN KEY (subcategory_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id)
);

CREATE INDEX budget_cycle_idx ON annual_budget_items (organization_id, annual_cycle_id);

-- 5. Valores Mensais Normalizados (12 meses BIGINT)
CREATE TABLE annual_budget_item_months (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  budget_item_id UUID NOT NULL,
  month_number SMALLINT NOT NULL CHECK (month_number BETWEEN 1 AND 12),
  suggested_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (suggested_amount_minor >= 0),
  confirmed_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (confirmed_amount_minor >= 0),
  UNIQUE (budget_item_id, month_number),
  FOREIGN KEY (budget_item_id, organization_id)
    REFERENCES annual_budget_items(id, organization_id) ON DELETE CASCADE
);

-- 6. Simulações What-If Isoladas
CREATE TABLE what_if_simulations (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  base_annual_cycle_id UUID NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PROMOTED', 'DISCARDED')),
  promoted_at TIMESTAMPTZ,
  promoted_by_user_id UUID REFERENCES users(id),
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (base_annual_cycle_id, organization_id, context_id)
    REFERENCES annual_cycles(id, organization_id, context_id)
);

-- 7. Ajustes Hipotéticos What-If
CREATE TABLE what_if_adjustments (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  simulation_id UUID NOT NULL,
  adjustment_type TEXT NOT NULL CHECK (adjustment_type IN ('ADD_ONE_OFF', 'ADD_RECURRENCE', 'MODIFY_RECURRENCE', 'SUSPEND_RECURRENCE', 'ADD_COMMITMENT', 'CATEGORY_DELTA', 'ADD_PLANNED_RESERVE')),
  label TEXT NOT NULL,
  entry_kind TEXT CHECK (entry_kind IS NULL OR entry_kind IN ('INCOME', 'EXPENSE')),
  target_recurrence_rule_id UUID,
  target_category_id UUID,
  amount_minor BIGINT,
  delta_percent_bps INT,
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  installments_count INT,
  start_year_month CHAR(7) NOT NULL,
  end_year_month CHAR(7),
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (simulation_id, organization_id, context_id)
    REFERENCES what_if_simulations(id, organization_id, context_id) ON DELETE CASCADE,
  FOREIGN KEY (target_recurrence_rule_id, organization_id, context_id)
    REFERENCES recurrence_rules(id, organization_id, context_id),
  FOREIGN KEY (target_category_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id)
);

-- 8. Extensões em financial_entries (ADR-007, ADR-009, ADR-010)
ALTER TABLE financial_entries
  ADD COLUMN IF NOT EXISTS commitment_schedule_version INT NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS closed_cycle_override_reason TEXT;

ALTER TABLE financial_entries
  ADD CONSTRAINT entries_recurrence_fk
    FOREIGN KEY (recurrence_rule_id, organization_id, context_id)
    REFERENCES recurrence_rules(id, organization_id, context_id),
  ADD CONSTRAINT entries_commitment_fk
    FOREIGN KEY (commitment_id, organization_id, context_id)
    REFERENCES financial_commitments(id, organization_id, context_id),
  ADD CONSTRAINT entries_annual_cycle_fk
    FOREIGN KEY (annual_cycle_id, organization_id, context_id)
    REFERENCES annual_cycles(id, organization_id, context_id);

CREATE UNIQUE INDEX entries_commitment_idemp_uq
  ON financial_entries (commitment_id, commitment_schedule_version, commitment_installment_no)
  WHERE commitment_id IS NOT NULL AND commitment_installment_no IS NOT NULL;

-- 9. Row-Level Security (RLS) Fail-Closed em todas as novas tabelas
ALTER TABLE recurrence_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE recurrence_rules FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON recurrence_rules
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE annual_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE annual_cycles FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON annual_cycles
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE financial_commitments ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_commitments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON financial_commitments
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE annual_budget_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE annual_budget_items FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON annual_budget_items
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE annual_budget_item_months ENABLE ROW LEVEL SECURITY;
ALTER TABLE annual_budget_item_months FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON annual_budget_item_months
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE what_if_simulations ENABLE ROW LEVEL SECURITY;
ALTER TABLE what_if_simulations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON what_if_simulations
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE what_if_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE what_if_adjustments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON what_if_adjustments
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

-- 10. Permissões estritas para finance_app
GRANT SELECT, INSERT, UPDATE, DELETE ON recurrence_rules TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON annual_cycles TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON financial_commitments TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON annual_budget_items TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON annual_budget_item_months TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON what_if_simulations TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON what_if_adjustments TO finance_app;

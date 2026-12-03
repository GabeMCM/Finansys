-- TASK-003: Stage 4 Reserves Migration (Financial Reserves, Append-Only Reserve Movements, Reserve Schedules + RLS)
-- PostgreSQL 18+

-- 1. Reservas Financeiras
CREATE TABLE financial_reserves (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  linked_account_id UUID,
  name TEXT NOT NULL,
  description TEXT,
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  target_amount_minor BIGINT CHECK (target_amount_minor IS NULL OR target_amount_minor > 0),
  target_date DATE,
  planned_monthly_contribution_minor BIGINT CHECK (planned_monthly_contribution_minor IS NULL OR planned_monthly_contribution_minor >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'CANCELLED')),
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancellation_reason TEXT,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id),
  FOREIGN KEY (linked_account_id, organization_id, context_id)
    REFERENCES financial_accounts(id, organization_id, context_id)
);

CREATE UNIQUE INDEX reserves_active_name_uq
  ON financial_reserves (organization_id, context_id, lower(name))
  WHERE status = 'ACTIVE';

CREATE INDEX reserves_ctx_status_idx
  ON financial_reserves (organization_id, context_id, status);

CREATE INDEX reserves_linked_acc_idx
  ON financial_reserves (organization_id, linked_account_id)
  WHERE linked_account_id IS NOT NULL AND status = 'ACTIVE';

-- 2. Cronogramas Recorrentes de Aportes em Reservas (PD-02, PD-04, ADR-015)
CREATE TABLE reserve_schedules (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  reserve_id UUID NOT NULL,
  planned_amount_minor BIGINT NOT NULL CHECK (planned_amount_minor > 0),
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  frequency TEXT NOT NULL CHECK (frequency IN ('WEEKLY', 'BIWEEKLY_14D', 'SEMI_MONTHLY', 'MONTHLY', 'BIMONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL', 'CUSTOM')),
  custom_interval_unit TEXT CHECK (custom_interval_unit IS NULL OR custom_interval_unit IN ('DAY', 'WEEK', 'MONTH')),
  custom_interval_value INT CHECK (custom_interval_value IS NULL OR custom_interval_value >= 1),
  nominal_day SMALLINT NOT NULL CHECK (nominal_day BETWEEN 1 AND 31),
  semi_monthly_second_day SMALLINT CHECK (semi_monthly_second_day IS NULL OR semi_monthly_second_day BETWEEN 1 AND 31),
  short_month_policy TEXT NOT NULL DEFAULT 'LAST_CALENDAR_DAY' CHECK (short_month_policy IN ('LAST_CALENDAR_DAY', 'LAST_BUSINESS_DAY')),
  weekend_policy TEXT NOT NULL DEFAULT 'KEEP' CHECK (weekend_policy IN ('KEEP', 'PREVIOUS_FRIDAY', 'NEXT_MONDAY')),
  start_date DATE NOT NULL,
  end_date DATE,
  suggested_source_account_id UUID,
  default_contribution_mode TEXT NOT NULL DEFAULT 'VIRTUAL' CHECK (default_contribution_mode IN ('VIRTUAL', 'TRANSFER')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PAUSED', 'ENDED')),
  skipped_occurrence_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (reserve_id, organization_id, context_id)
    REFERENCES financial_reserves(id, organization_id, context_id) ON DELETE CASCADE,
  FOREIGN KEY (suggested_source_account_id, organization_id, context_id)
    REFERENCES financial_accounts(id, organization_id, context_id),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX rsched_ctx_status_idx
  ON reserve_schedules (organization_id, context_id, status);

CREATE UNIQUE INDEX rsched_reserve_uq
  ON reserve_schedules (reserve_id);

-- 3. Razão Append-Only de Movimentações de Reservas (ADR-012)
CREATE TABLE reserve_movements (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  reserve_id UUID NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN ('CONTRIBUTION', 'RETURN_TO_FREE', 'EXPENSE_UTILIZATION', 'REVERSAL')),
  direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  movement_date DATE NOT NULL,
  notes TEXT,
  linked_transfer_id UUID,
  linked_entry_id UUID,
  linked_ledger_movement_id UUID,
  reserve_schedule_id UUID,
  schedule_occurrence_key TEXT,
  applied_exchange_rate NUMERIC(18, 8) NOT NULL DEFAULT 1 CHECK (applied_exchange_rate > 0),
  reverses_movement_id UUID,
  reversed_by_movement_id UUID,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (reserve_id, organization_id, context_id)
    REFERENCES financial_reserves(id, organization_id, context_id),
  FOREIGN KEY (linked_transfer_id, organization_id)
    REFERENCES transfers(id, organization_id),
  FOREIGN KEY (linked_entry_id, organization_id, context_id)
    REFERENCES financial_entries(id, organization_id, context_id),
  FOREIGN KEY (linked_ledger_movement_id, organization_id)
    REFERENCES ledger_movements(id, organization_id),
  FOREIGN KEY (reserve_schedule_id, organization_id, context_id)
    REFERENCES reserve_schedules(id, organization_id, context_id),
  CHECK (
    (movement_type = 'CONTRIBUTION' AND direction = 'IN')
    OR (movement_type IN ('RETURN_TO_FREE', 'EXPENSE_UTILIZATION') AND direction = 'OUT')
    OR (movement_type = 'REVERSAL')
  )
);

CREATE UNIQUE INDEX rmov_sched_idemp_uq
  ON reserve_movements (reserve_schedule_id, schedule_occurrence_key)
  WHERE reserve_schedule_id IS NOT NULL
    AND schedule_occurrence_key IS NOT NULL
    AND reversed_by_movement_id IS NULL;

CREATE INDEX rmov_res_date_idx
  ON reserve_movements (organization_id, context_id, reserve_id, movement_date DESC, created_at DESC);

-- 4. Extensão em annual_budget_items para eliminar dupla contagem com Etapa 3 (ADR-015)
ALTER TABLE annual_budget_items
  ADD COLUMN IF NOT EXISTS reserve_id UUID;

ALTER TABLE annual_budget_items
  ADD CONSTRAINT budget_items_reserve_fk
    FOREIGN KEY (reserve_id, organization_id, context_id)
    REFERENCES financial_reserves(id, organization_id, context_id);

-- 5. Trigger Append-Only em reserve_movements (ADR-012)
CREATE OR REPLACE FUNCTION prevent_reserve_movement_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'reserve_movements is append-only and cannot be deleted' USING ERRCODE = '42501';
  END IF;

  IF OLD.reversed_by_movement_id IS NULL
     AND NEW.reversed_by_movement_id IS NOT NULL
     AND NEW.id IS NOT DISTINCT FROM OLD.id
     AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
     AND NEW.context_id IS NOT DISTINCT FROM OLD.context_id
     AND NEW.reserve_id IS NOT DISTINCT FROM OLD.reserve_id
     AND NEW.movement_type IS NOT DISTINCT FROM OLD.movement_type
     AND NEW.direction IS NOT DISTINCT FROM OLD.direction
     AND NEW.amount_minor IS NOT DISTINCT FROM OLD.amount_minor
     AND NEW.currency_code IS NOT DISTINCT FROM OLD.currency_code
     AND NEW.movement_date IS NOT DISTINCT FROM OLD.movement_date
     AND NEW.notes IS NOT DISTINCT FROM OLD.notes
     AND NEW.linked_transfer_id IS NOT DISTINCT FROM OLD.linked_transfer_id
     AND NEW.linked_entry_id IS NOT DISTINCT FROM OLD.linked_entry_id
     AND NEW.linked_ledger_movement_id IS NOT DISTINCT FROM OLD.linked_ledger_movement_id
     AND NEW.reserve_schedule_id IS NOT DISTINCT FROM OLD.reserve_schedule_id
     AND NEW.schedule_occurrence_key IS NOT DISTINCT FROM OLD.schedule_occurrence_key
     AND NEW.applied_exchange_rate IS NOT DISTINCT FROM OLD.applied_exchange_rate
     AND NEW.reverses_movement_id IS NOT DISTINCT FROM OLD.reverses_movement_id
     AND NEW.created_by_user_id IS NOT DISTINCT FROM OLD.created_by_user_id
     AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'reserve_movements financial columns are immutable' USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_reserve_movements_immutable
  BEFORE UPDATE OR DELETE ON reserve_movements
  FOR EACH ROW EXECUTE FUNCTION prevent_reserve_movement_mutation();

-- 6. Row-Level Security (RLS) Fail-Closed em todas as novas tabelas
ALTER TABLE financial_reserves ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_reserves FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON financial_reserves
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE reserve_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE reserve_schedules FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON reserve_schedules
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE reserve_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE reserve_movements FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON reserve_movements
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

-- 7. Permissões estritas para finance_app
GRANT SELECT, INSERT, UPDATE, DELETE ON financial_reserves TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON reserve_schedules TO finance_app;
GRANT SELECT, INSERT, UPDATE ON reserve_movements TO finance_app;
REVOKE DELETE ON reserve_movements FROM finance_app;

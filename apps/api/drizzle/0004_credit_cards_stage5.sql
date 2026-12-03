-- ============================================================================
-- Stage 5: Cartões de Crédito, Faturas, Parcelamentos, Rolagem e Compras Internacionais
-- ADR-016 a ADR-019
-- ============================================================================

-- 1. Cadastro de Cartões de Crédito
CREATE TABLE credit_cards (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  name TEXT NOT NULL,
  issuer TEXT,
  holder_name TEXT,
  last_four_digits CHAR(4),
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  credit_limit_minor BIGINT NOT NULL CHECK (credit_limit_minor >= 0),
  closing_day SMALLINT NOT NULL CHECK (closing_day BETWEEN 1 AND 31),
  due_day SMALLINT NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  default_payment_account_id UUID,
  default_monthly_interest_rate NUMERIC(9, 6) NOT NULL DEFAULT 0 CHECK (default_monthly_interest_rate >= 0),
  default_fine_rate NUMERIC(9, 6) NOT NULL DEFAULT 0 CHECK (default_fine_rate >= 0),
  default_iof_daily_rate NUMERIC(9, 6) NOT NULL DEFAULT 0 CHECK (default_iof_daily_rate >= 0),
  default_iof_additional_rate NUMERIC(9, 6) NOT NULL DEFAULT 0 CHECK (default_iof_additional_rate >= 0),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'BLOCKED', 'CANCELLED')),
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id),
  FOREIGN KEY (default_payment_account_id, organization_id, context_id)
    REFERENCES financial_accounts(id, organization_id, context_id)
);

CREATE UNIQUE INDEX ccards_active_name_uq
  ON credit_cards (organization_id, context_id, lower(name))
  WHERE status IN ('ACTIVE', 'BLOCKED');

CREATE INDEX ccards_ctx_status_idx
  ON credit_cards (organization_id, context_id, status);

-- 2. Faturas Mensais (indexadas pelo mês de vencimento — ADR-016)
CREATE TABLE credit_card_invoices (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  credit_card_id UUID NOT NULL,
  reference_year INT NOT NULL CHECK (reference_year BETWEEN 2000 AND 2100),
  reference_month SMALLINT NOT NULL CHECK (reference_month BETWEEN 1 AND 12),
  closing_date DATE NOT NULL,
  due_date DATE NOT NULL,
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  status TEXT NOT NULL DEFAULT 'OPEN'
    CHECK (status IN ('OPEN', 'CLOSED', 'PARTIALLY_PAID', 'ROLLED_OVER', 'PAID')),
  closed_at TIMESTAMPTZ,
  rolled_from_invoice_id UUID,
  rolled_to_invoice_id UUID,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  UNIQUE (credit_card_id, reference_year, reference_month),
  FOREIGN KEY (credit_card_id, organization_id, context_id)
    REFERENCES credit_cards(id, organization_id, context_id),
  CHECK (due_date >= closing_date)
);

CREATE INDEX cc_inv_ctx_due_idx
  ON credit_card_invoices (organization_id, context_id, due_date, status);

CREATE INDEX cc_inv_card_period_idx
  ON credit_card_invoices (organization_id, credit_card_id, reference_year, reference_month);

-- 3. Compras no Cartão (preserva valor/moeda originais para conferência cambial — ADR-017)
CREATE TABLE credit_card_purchases (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  credit_card_id UUID NOT NULL,
  category_id UUID NOT NULL,
  subcategory_id UUID,
  description TEXT NOT NULL,
  notes TEXT,
  purchase_date DATE NOT NULL,
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  total_amount_minor BIGINT NOT NULL CHECK (total_amount_minor > 0),
  original_amount_minor BIGINT NOT NULL CHECK (original_amount_minor > 0),
  original_currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  initial_exchange_rate NUMERIC(18, 8) NOT NULL DEFAULT 1 CHECK (initial_exchange_rate > 0),
  exchange_rate_id UUID REFERENCES exchange_rates(id),
  is_international BOOLEAN NOT NULL DEFAULT false,
  installments_count INT NOT NULL DEFAULT 1 CHECK (installments_count BETWEEN 1 AND 120),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CANCELLED')),
  cancelled_at TIMESTAMPTZ,
  cancelled_by_user_id UUID REFERENCES users(id),
  cancellation_reason TEXT,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (credit_card_id, organization_id, context_id)
    REFERENCES credit_cards(id, organization_id, context_id),
  FOREIGN KEY (category_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id),
  FOREIGN KEY (subcategory_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id)
);

CREATE INDEX cc_purch_card_date_idx
  ON credit_card_purchases (organization_id, credit_card_id, purchase_date DESC);

-- 4. Itens de Fatura (parcelas, ajustes cambiais, rolagem, estornos, antecipações e saldo credor)
CREATE TABLE credit_card_invoice_items (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  credit_card_id UUID NOT NULL,
  invoice_id UUID NOT NULL,
  purchase_id UUID,
  item_type TEXT NOT NULL CHECK (item_type IN (
    'PURCHASE_INSTALLMENT',
    'FX_ADJUSTMENT',
    'ROLLOVER_PRINCIPAL',
    'ROLLOVER_CHARGE',
    'REFUND',
    'ANTICIPATION_DISCOUNT',
    'CREDIT_CARRYOVER',
    'CREDIT_CARRYOVER_TRANSFER'
  )),
  installment_no INT,
  total_installments INT,
  description TEXT NOT NULL,
  amount_minor BIGINT NOT NULL CHECK (amount_minor <> 0),
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  category_id UUID,
  subcategory_id UUID,
  occurred_date DATE NOT NULL,
  dre_eligible BOOLEAN NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CANCELLED')),
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (credit_card_id, organization_id, context_id)
    REFERENCES credit_cards(id, organization_id, context_id),
  FOREIGN KEY (invoice_id, organization_id, context_id)
    REFERENCES credit_card_invoices(id, organization_id, context_id),
  FOREIGN KEY (purchase_id, organization_id, context_id)
    REFERENCES credit_card_purchases(id, organization_id, context_id),
  FOREIGN KEY (category_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id),
  FOREIGN KEY (subcategory_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id)
);

CREATE UNIQUE INDEX cc_items_inst_idemp_uq
  ON credit_card_invoice_items (purchase_id, installment_no)
  WHERE purchase_id IS NOT NULL
    AND item_type = 'PURCHASE_INSTALLMENT'
    AND status = 'ACTIVE';

CREATE INDEX cc_items_invoice_idx
  ON credit_card_invoice_items (organization_id, invoice_id, status);

CREATE INDEX cc_items_card_active_idx
  ON credit_card_invoice_items (organization_id, credit_card_id, status);

-- 5. Pagamentos de Fatura (ligação atômica ao Razão Bancário e opcionalmente a Reserva — ADR-018)
CREATE TABLE credit_card_payments (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  credit_card_id UUID NOT NULL,
  invoice_id UUID NOT NULL,
  account_id UUID NOT NULL,
  ledger_movement_id UUID NOT NULL,
  reserve_id UUID,
  reserve_movement_id UUID,
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  payment_date DATE NOT NULL,
  payment_kind TEXT NOT NULL CHECK (payment_kind IN ('FULL', 'PARTIAL', 'ADVANCE')),
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'REVERSED')),
  reversed_at TIMESTAMPTZ,
  reversed_by_user_id UUID REFERENCES users(id),
  reversal_reason TEXT,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (credit_card_id, organization_id, context_id)
    REFERENCES credit_cards(id, organization_id, context_id),
  FOREIGN KEY (invoice_id, organization_id, context_id)
    REFERENCES credit_card_invoices(id, organization_id, context_id),
  FOREIGN KEY (account_id, organization_id, context_id)
    REFERENCES financial_accounts(id, organization_id, context_id),
  FOREIGN KEY (ledger_movement_id, organization_id)
    REFERENCES ledger_movements(id, organization_id) DEFERRABLE INITIALLY DEFERRED,
  FOREIGN KEY (reserve_id, organization_id, context_id)
    REFERENCES financial_reserves(id, organization_id, context_id),
  FOREIGN KEY (reserve_movement_id, organization_id)
    REFERENCES reserve_movements(id, organization_id) DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX cc_pay_inv_idx
  ON credit_card_payments (organization_id, invoice_id, status);

-- 6. Extensões aditivas em ledger_movements e reserve_movements (ADR-018 / PD-06)
ALTER TABLE ledger_movements
  ADD CONSTRAINT ledger_cc_payment_fk
    FOREIGN KEY (credit_card_payment_id, organization_id)
    REFERENCES credit_card_payments(id, organization_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE reserve_movements
  ADD COLUMN IF NOT EXISTS linked_credit_card_payment_id UUID;

ALTER TABLE reserve_movements
  ADD CONSTRAINT rmov_cc_payment_fk
    FOREIGN KEY (linked_credit_card_payment_id, organization_id)
    REFERENCES credit_card_payments(id, organization_id) DEFERRABLE INITIALLY DEFERRED;

DO $$
DECLARE
  c RECORD;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'reserve_movements'::regclass
      AND contype = 'c'
  LOOP
    EXECUTE format('ALTER TABLE reserve_movements DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE reserve_movements
  ADD CONSTRAINT rmov_amount_pos_chk CHECK (amount_minor > 0),
  ADD CONSTRAINT rmov_rate_pos_chk CHECK (applied_exchange_rate > 0),
  ADD CONSTRAINT rmov_direction_chk CHECK (direction IN ('IN', 'OUT')),
  ADD CONSTRAINT rmov_type_chk CHECK (movement_type IN (
    'CONTRIBUTION',
    'RETURN_TO_FREE',
    'EXPENSE_UTILIZATION',
    'INVOICE_UTILIZATION',
    'REVERSAL'
  )),
  ADD CONSTRAINT rmov_type_direction_chk CHECK (
    (movement_type = 'CONTRIBUTION' AND direction = 'IN')
    OR (movement_type IN ('RETURN_TO_FREE', 'EXPENSE_UTILIZATION', 'INVOICE_UTILIZATION') AND direction = 'OUT')
    OR (movement_type = 'REVERSAL')
  );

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
     AND NEW.linked_credit_card_payment_id IS NOT DISTINCT FROM OLD.linked_credit_card_payment_id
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

-- 7. Row-Level Security (RLS) Fail-Closed em todas as novas tabelas
ALTER TABLE credit_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_cards FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON credit_cards
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE credit_card_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_card_invoices FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON credit_card_invoices
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE credit_card_purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_card_purchases FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON credit_card_purchases
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE credit_card_invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_card_invoice_items FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON credit_card_invoice_items
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE credit_card_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_card_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON credit_card_payments
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

-- 8. Permissões estritas para finance_app
GRANT SELECT, INSERT, UPDATE, DELETE ON credit_cards TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON credit_card_invoices TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON credit_card_purchases TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON credit_card_invoice_items TO finance_app;
GRANT SELECT, INSERT, UPDATE ON credit_card_payments TO finance_app;
REVOKE DELETE ON credit_card_payments FROM finance_app;

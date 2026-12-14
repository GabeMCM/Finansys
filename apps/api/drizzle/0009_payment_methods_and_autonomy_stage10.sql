-- ============================================================================
-- Stage 10: Formas de Pagamento por Conta, Autonomia OWNER & Sem Descrição
-- (TASK-011 / ADR-036 a ADR-039)
-- ============================================================================

-- 1. Tabela account_payment_methods (Formas de Pagamento por Conta/Banco)
CREATE TABLE IF NOT EXISTS account_payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  context_id UUID NOT NULL,
  account_id UUID NOT NULL REFERENCES financial_accounts(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  method_kind TEXT NOT NULL CHECK (
    method_kind IN (
      'PIX', 'TED', 'DOC', 'BOLETO', 'DEBIT_CARD',
      'CASH', 'DIRECT_DEBIT', 'CHECK', 'VOUCHER', 'DIGITAL_WALLET', 'OTHER'
    )
  ),
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 100 CHECK (sort_order >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT apm_account_id_id_uq UNIQUE (account_id, id),
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS apm_acc_name_uq
  ON account_payment_methods (account_id, lower(name));

CREATE UNIQUE INDEX IF NOT EXISTS apm_acc_code_uq
  ON account_payment_methods (account_id, code);

CREATE UNIQUE INDEX IF NOT EXISTS apm_acc_default_uq
  ON account_payment_methods (account_id)
  WHERE is_default = true AND is_active = true;

CREATE INDEX IF NOT EXISTS apm_ctx_acc_active_idx
  ON account_payment_methods (organization_id, context_id, account_id, is_active, sort_order);

-- 2. Backfill idempotente dos presets por account_type para contas existentes
WITH presets (account_type, code, name, method_kind, is_default, sort_order) AS (
  VALUES
    ('CHECKING', 'PIX', 'PIX', 'PIX', true, 10),
    ('CHECKING', 'DEBIT_CARD', 'Cartão de Débito', 'DEBIT_CARD', false, 20),
    ('CHECKING', 'TED', 'TED', 'TED', false, 30),
    ('CHECKING', 'BOLETO', 'Boleto Bancário', 'BOLETO', false, 40),
    ('CHECKING', 'DIRECT_DEBIT', 'Débito Automático', 'DIRECT_DEBIT', false, 50),

    ('SAVINGS', 'PIX', 'PIX', 'PIX', true, 10),
    ('SAVINGS', 'TED', 'TED', 'TED', false, 20),
    ('SAVINGS', 'DEBIT_CARD', 'Cartão de Débito', 'DEBIT_CARD', false, 30),

    ('DIGITAL_WALLET', 'PIX', 'PIX', 'PIX', true, 10),
    ('DIGITAL_WALLET', 'WALLET_BALANCE', 'Saldo da Carteira', 'DIGITAL_WALLET', false, 20),
    ('DIGITAL_WALLET', 'DEBIT_CARD', 'Cartão de Débito', 'DEBIT_CARD', false, 30),
    ('DIGITAL_WALLET', 'BOLETO', 'Boleto Bancário', 'BOLETO', false, 40),

    ('CASH', 'CASH', 'Dinheiro em Espécie', 'CASH', true, 10),

    ('INVESTMENT', 'TED', 'TED', 'TED', true, 10),
    ('INVESTMENT', 'PIX', 'PIX', 'PIX', false, 20),

    ('OTHER', 'PIX', 'PIX', 'PIX', true, 10),
    ('OTHER', 'CASH', 'Dinheiro em Espécie', 'CASH', false, 20),
    ('OTHER', 'TED', 'TED', 'TED', false, 30)
)
INSERT INTO account_payment_methods (
  organization_id,
  context_id,
  account_id,
  code,
  name,
  method_kind,
  is_default,
  is_active,
  sort_order
)
SELECT
  fa.organization_id,
  fa.context_id,
  fa.id,
  p.code,
  p.name,
  p.method_kind,
  p.is_default,
  true,
  p.sort_order
FROM financial_accounts fa
JOIN presets p ON p.account_type = fa.account_type
WHERE NOT EXISTS (
  SELECT 1 FROM account_payment_methods existing
  WHERE existing.account_id = fa.id
);

-- RLS Fail-Closed e permissões finance_app em account_payment_methods
ALTER TABLE account_payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_payment_methods FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON account_payment_methods;
CREATE POLICY tenant_isolation_policy ON account_payment_methods
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

GRANT SELECT, INSERT, UPDATE, DELETE ON account_payment_methods TO finance_app;

-- 3. Colunas & FKs compostas (Conta × Forma de Pagamento) e is_description_auto_derived
ALTER TABLE financial_entries
  ADD COLUMN IF NOT EXISTS expected_payment_method_id UUID,
  ADD COLUMN IF NOT EXISTS is_description_auto_derived BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE financial_entries
  DROP CONSTRAINT IF EXISTS entries_expected_pm_requires_acc_chk,
  DROP CONSTRAINT IF EXISTS entries_expected_acc_pm_fk;

ALTER TABLE financial_entries
  ADD CONSTRAINT entries_expected_pm_requires_acc_chk
    CHECK (expected_payment_method_id IS NULL OR expected_account_id IS NOT NULL),
  ADD CONSTRAINT entries_expected_acc_pm_fk
    FOREIGN KEY (expected_account_id, expected_payment_method_id)
    REFERENCES account_payment_methods (account_id, id);

ALTER TABLE ledger_movements
  ADD COLUMN IF NOT EXISTS payment_method_id UUID;

ALTER TABLE ledger_movements
  DROP CONSTRAINT IF EXISTS ledger_movements_acc_pm_fk;

ALTER TABLE ledger_movements
  ADD CONSTRAINT ledger_movements_acc_pm_fk
    FOREIGN KEY (account_id, payment_method_id)
    REFERENCES account_payment_methods (account_id, id);

ALTER TABLE transfers
  ADD COLUMN IF NOT EXISTS source_payment_method_id UUID,
  ADD COLUMN IF NOT EXISTS destination_payment_method_id UUID;

ALTER TABLE transfers
  DROP CONSTRAINT IF EXISTS transfers_src_acc_pm_fk,
  DROP CONSTRAINT IF EXISTS transfers_dst_acc_pm_fk;

ALTER TABLE transfers
  ADD CONSTRAINT transfers_src_acc_pm_fk
    FOREIGN KEY (source_account_id, source_payment_method_id)
    REFERENCES account_payment_methods (account_id, id),
  ADD CONSTRAINT transfers_dst_acc_pm_fk
    FOREIGN KEY (target_account_id, destination_payment_method_id)
    REFERENCES account_payment_methods (account_id, id);

ALTER TABLE credit_card_payments
  ADD COLUMN IF NOT EXISTS payment_method_id UUID;

ALTER TABLE credit_card_payments
  DROP CONSTRAINT IF EXISTS cc_payments_acc_pm_fk;

ALTER TABLE credit_card_payments
  ADD CONSTRAINT cc_payments_acc_pm_fk
    FOREIGN KEY (account_id, payment_method_id)
    REFERENCES account_payment_methods (account_id, id);

ALTER TABLE reserve_movements
  ADD COLUMN IF NOT EXISTS payment_method_id UUID REFERENCES account_payment_methods(id);

ALTER TABLE reserve_schedules
  ADD COLUMN IF NOT EXISTS suggested_source_payment_method_id UUID;

ALTER TABLE reserve_schedules
  DROP CONSTRAINT IF EXISTS reserve_sched_pm_requires_acc_chk,
  DROP CONSTRAINT IF EXISTS reserve_sched_acc_pm_fk;

ALTER TABLE reserve_schedules
  ADD CONSTRAINT reserve_sched_pm_requires_acc_chk
    CHECK (suggested_source_payment_method_id IS NULL OR suggested_source_account_id IS NOT NULL),
  ADD CONSTRAINT reserve_sched_acc_pm_fk
    FOREIGN KEY (suggested_source_account_id, suggested_source_payment_method_id)
    REFERENCES account_payment_methods (account_id, id);

ALTER TABLE recurrence_rules
  ADD COLUMN IF NOT EXISTS expected_payment_method_id UUID;

ALTER TABLE recurrence_rules
  DROP CONSTRAINT IF EXISTS recurrence_expected_pm_requires_acc_chk,
  DROP CONSTRAINT IF EXISTS recurrence_expected_acc_pm_fk;

ALTER TABLE recurrence_rules
  ADD CONSTRAINT recurrence_expected_pm_requires_acc_chk
    CHECK (expected_payment_method_id IS NULL OR expected_account_id IS NOT NULL),
  ADD CONSTRAINT recurrence_expected_acc_pm_fk
    FOREIGN KEY (expected_account_id, expected_payment_method_id)
    REFERENCES account_payment_methods (account_id, id);

ALTER TABLE financial_commitments
  ADD COLUMN IF NOT EXISTS expected_payment_method_id UUID;

ALTER TABLE financial_commitments
  DROP CONSTRAINT IF EXISTS commitments_expected_pm_requires_acc_chk,
  DROP CONSTRAINT IF EXISTS commitments_expected_acc_pm_fk;

ALTER TABLE financial_commitments
  ADD CONSTRAINT commitments_expected_pm_requires_acc_chk
    CHECK (expected_payment_method_id IS NULL OR expected_account_id IS NOT NULL),
  ADD CONSTRAINT commitments_expected_acc_pm_fk
    FOREIGN KEY (expected_account_id, expected_payment_method_id)
    REFERENCES account_payment_methods (account_id, id);

-- 4. Índices parciais para verificação rápida de uso/exclusão e filtros
CREATE INDEX IF NOT EXISTS entries_expected_pm_idx
  ON financial_entries (expected_payment_method_id)
  WHERE expected_payment_method_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS ledger_movements_pm_idx
  ON ledger_movements (payment_method_id)
  WHERE payment_method_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS transfers_src_pm_idx
  ON transfers (source_payment_method_id)
  WHERE source_payment_method_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS transfers_dst_pm_idx
  ON transfers (destination_payment_method_id)
  WHERE destination_payment_method_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS cc_payments_pm_idx
  ON credit_card_payments (payment_method_id)
  WHERE payment_method_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS reserve_movements_pm_idx
  ON reserve_movements (payment_method_id)
  WHERE payment_method_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS reserve_schedules_pm_idx
  ON reserve_schedules (suggested_source_payment_method_id)
  WHERE suggested_source_payment_method_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS recurrence_expected_pm_idx
  ON recurrence_rules (expected_payment_method_id)
  WHERE expected_payment_method_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS commitments_expected_pm_idx
  ON financial_commitments (expected_payment_method_id)
  WHERE expected_payment_method_id IS NOT NULL;

-- 5. Trigger de coerência Conta × Forma de Pagamento em reserve_movements
CREATE OR REPLACE FUNCTION enforce_reserve_movement_payment_method_account()
RETURNS trigger AS $$
DECLARE
  v_pm_account_id UUID;
  v_pm_org_id UUID;
  v_pm_ctx_id UUID;
  v_linked_account_id UUID;
  v_transfer_src UUID;
  v_transfer_dst UUID;
  v_ledger_acc UUID;
  v_cc_acc UUID;
BEGIN
  IF NEW.payment_method_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT account_id, organization_id, context_id
  INTO v_pm_account_id, v_pm_org_id, v_pm_ctx_id
  FROM account_payment_methods
  WHERE id = NEW.payment_method_id;

  IF v_pm_account_id IS NULL THEN
    RAISE EXCEPTION 'Payment method % does not exist', NEW.payment_method_id USING ERRCODE = '23503';
  END IF;

  IF v_pm_org_id <> NEW.organization_id OR v_pm_ctx_id <> NEW.context_id THEN
    RAISE EXCEPTION 'Payment method tenant/context mismatch in reserve_movements' USING ERRCODE = '23514';
  END IF;

  IF NEW.linked_transfer_id IS NOT NULL THEN
    SELECT source_account_id, target_account_id
    INTO v_transfer_src, v_transfer_dst
    FROM transfers
    WHERE id = NEW.linked_transfer_id
      AND organization_id = NEW.organization_id;

    IF v_pm_account_id <> v_transfer_src AND v_pm_account_id <> v_transfer_dst THEN
      RAISE EXCEPTION 'Payment method account % does not match linked transfer accounts', v_pm_account_id USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.linked_ledger_movement_id IS NOT NULL THEN
    SELECT account_id
    INTO v_ledger_acc
    FROM ledger_movements
    WHERE id = NEW.linked_ledger_movement_id
      AND organization_id = NEW.organization_id;

    IF v_ledger_acc IS DISTINCT FROM v_pm_account_id THEN
      RAISE EXCEPTION 'Payment method account % does not match linked ledger movement account %', v_pm_account_id, v_ledger_acc USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.linked_credit_card_payment_id IS NOT NULL THEN
    SELECT account_id
    INTO v_cc_acc
    FROM credit_card_payments
    WHERE id = NEW.linked_credit_card_payment_id
      AND organization_id = NEW.organization_id;

    IF v_cc_acc IS DISTINCT FROM v_pm_account_id THEN
      RAISE EXCEPTION 'Payment method account % does not match linked credit card payment account %', v_pm_account_id, v_cc_acc USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  -- Movimentos puramente virtuais sem transferência nem movimentação bancária não devem carregar payment_method_id
  SELECT linked_account_id
  INTO v_linked_account_id
  FROM financial_reserves
  WHERE id = NEW.reserve_id
    AND organization_id = NEW.organization_id;

  IF v_linked_account_id IS NULL OR v_linked_account_id IS DISTINCT FROM v_pm_account_id THEN
    RAISE EXCEPTION 'Virtual reserve movement cannot bind payment_method_id to unlinked account' USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_reserve_movements_pm_account ON reserve_movements;
CREATE TRIGGER trg_reserve_movements_pm_account
  BEFORE INSERT ON reserve_movements
  FOR EACH ROW EXECUTE FUNCTION enforce_reserve_movement_payment_method_account();

-- 6. Preservar imutabilidade append-only incluindo payment_method_id
CREATE OR REPLACE FUNCTION prevent_ledger_movement_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ledger_movements is append-only and cannot be deleted' USING ERRCODE = '42501';
  END IF;

  IF OLD.reversed_by_movement_id IS NULL
     AND NEW.reversed_by_movement_id IS NOT NULL
     AND NEW.id IS NOT DISTINCT FROM OLD.id
     AND NEW.organization_id IS NOT DISTINCT FROM OLD.organization_id
     AND NEW.context_id IS NOT DISTINCT FROM OLD.context_id
     AND NEW.account_id IS NOT DISTINCT FROM OLD.account_id
     AND NEW.movement_type IS NOT DISTINCT FROM OLD.movement_type
     AND NEW.direction IS NOT DISTINCT FROM OLD.direction
     AND NEW.amount_minor IS NOT DISTINCT FROM OLD.amount_minor
     AND NEW.currency_code IS NOT DISTINCT FROM OLD.currency_code
     AND NEW.base_amount_minor IS NOT DISTINCT FROM OLD.base_amount_minor
     AND NEW.base_currency_code IS NOT DISTINCT FROM OLD.base_currency_code
     AND NEW.applied_exchange_rate IS NOT DISTINCT FROM OLD.applied_exchange_rate
     AND NEW.movement_date IS NOT DISTINCT FROM OLD.movement_date
     AND NEW.financial_entry_id IS NOT DISTINCT FROM OLD.financial_entry_id
     AND NEW.transfer_id IS NOT DISTINCT FROM OLD.transfer_id
     AND NEW.credit_card_payment_id IS NOT DISTINCT FROM OLD.credit_card_payment_id
     AND NEW.reconciliation_id IS NOT DISTINCT FROM OLD.reconciliation_id
     AND NEW.reverses_movement_id IS NOT DISTINCT FROM OLD.reverses_movement_id
     AND NEW.payment_method_id IS NOT DISTINCT FROM OLD.payment_method_id
     AND NEW.description IS NOT DISTINCT FROM OLD.description
     AND NEW.created_by_user_id IS NOT DISTINCT FROM OLD.created_by_user_id
     AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'ledger_movements financial columns are immutable' USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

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
     AND NEW.payment_method_id IS NOT DISTINCT FROM OLD.payment_method_id
     AND NEW.created_by_user_id IS NOT DISTINCT FROM OLD.created_by_user_id
     AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'reserve_movements financial columns are immutable' USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

-- 7. Permitir cascade de exclusão de categoria de sistema exclusivamente ao excluir perfil financeiro sem movimentações
CREATE OR REPLACE FUNCTION enforce_category_tree_integrity()
RETURNS trigger AS $$
DECLARE
  v_parent_id UUID;
  v_parent_parent_id UUID;
  v_parent_nature TEXT;
  v_parent_active BOOLEAN;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.system_code IS NOT NULL THEN
      IF current_setting('app.deleting_context_id', true) = OLD.context_id::text
         AND NOT EXISTS (
           SELECT 1 FROM financial_entries fe
           WHERE fe.organization_id = OLD.organization_id
             AND fe.context_id = OLD.context_id
           LIMIT 1
         )
      THEN
        RETURN OLD;
      END IF;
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


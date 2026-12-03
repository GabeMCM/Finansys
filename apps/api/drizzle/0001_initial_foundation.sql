-- TASK-001: Initial Foundation Migration (Marco 1: Etapas 1 & 2 + Multimoeda + RLS + Append-Only Triggers)
-- PostgreSQL 18+

-- 1. Role de Execução da Aplicação (sem privilégio de superusuário e sem BYPASSRLS)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'finance_app') THEN
    CREATE ROLE finance_app NOINHERIT LOGIN PASSWORD 'finance_app_dev_password';
  END IF;
END
$$;

-- 2. Funções Auxiliares de Contexto RLS (ADR-002)
CREATE OR REPLACE FUNCTION app_current_org_id() RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.current_organization_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION app_current_user_id() RETURNS uuid AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$ LANGUAGE sql STABLE;

-- 3. Grupo B (Catálogo Global de Moedas - necessário para FK em organizations)
CREATE TABLE currencies (
  code CHAR(3) PRIMARY KEY,
  name TEXT NOT NULL,
  symbol TEXT NOT NULL,
  minor_units SMALLINT NOT NULL CHECK (minor_units BETWEEN 0 AND 4),
  is_active BOOLEAN NOT NULL DEFAULT true
);

INSERT INTO currencies (code, name, symbol, minor_units, is_active) VALUES
  ('BRL', 'Brazilian Real', 'R$', 2, true),
  ('USD', 'US Dollar', '$', 2, true),
  ('EUR', 'Euro', '€', 2, true),
  ('GBP', 'British Pound', '£', 2, true),
  ('JPY', 'Japanese Yen', '¥', 0, true),
  ('CHF', 'Swiss Franc', 'CHF', 2, true),
  ('CAD', 'Canadian Dollar', 'CA$', 2, true),
  ('AUD', 'Australian Dollar', 'A$', 2, true),
  ('ARS', 'Argentine Peso', 'ARS', 2, true),
  ('PYG', 'Paraguayan Guarani', '₲', 0, true),
  ('CLP', 'Chilean Peso', 'CLP$', 0, true),
  ('UYU', 'Uruguayan Peso', '$U', 2, true),
  ('MXN', 'Mexican Peso', 'MX$', 2, true),
  ('CNY', 'Chinese Yuan', '¥', 2, true),
  ('KWD', 'Kuwaiti Dinar', 'KD', 3, true)
ON CONFLICT (code) DO NOTHING;

-- 4. Grupo A — Identidade, Organizações e Permissões (Etapa 1)
CREATE TABLE users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  preferred_locale TEXT NOT NULL DEFAULT 'pt-BR',
  preferred_timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DISABLED')),
  email_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));

CREATE TABLE organizations (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  base_currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  default_timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  owner_user_id UUID NOT NULL REFERENCES users(id),
  committed_horizon_mode TEXT NOT NULL DEFAULT 'END_OF_MONTH'
    CHECK (committed_horizon_mode IN ('END_OF_MONTH', 'NEXT_30_DAYS')),
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'SUSPENDED', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id UUID NOT NULL,
  active_organization_id UUID REFERENCES organizations(id),
  token_hash TEXT NOT NULL UNIQUE,
  user_agent TEXT,
  ip_address INET,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by_id UUID REFERENCES refresh_tokens(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);
CREATE INDEX refresh_tokens_user_idx ON refresh_tokens (user_id);

CREATE TABLE password_reset_tokens (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX password_reset_user_idx ON password_reset_tokens (user_id);

CREATE TABLE organization_memberships (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('OWNER', 'MANAGER', 'OPERATOR', 'VIEWER', 'CUSTOM')),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'REVOKED')),
  invited_by_user_id UUID REFERENCES users(id),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id),
  UNIQUE (id, organization_id)
);

CREATE TABLE organization_invitations (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('MANAGER', 'OPERATOR', 'VIEWER', 'CUSTOM')),
  context_grants JSONB NOT NULL DEFAULT '[]'::jsonb,
  token_hash TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED')),
  invited_by_user_id UUID NOT NULL REFERENCES users(id),
  expires_at TIMESTAMPTZ NOT NULL,
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX org_invites_org_email_idx ON organization_invitations (organization_id, lower(email));

CREATE TABLE financial_contexts (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  context_type TEXT NOT NULL CHECK (context_type IN ('PERSONAL', 'FAMILY', 'BUSINESS', 'FREELANCE', 'OTHER')),
  description TEXT,
  default_currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  timezone TEXT NOT NULL DEFAULT 'America/Sao_Paulo',
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id)
);

CREATE UNIQUE INDEX ctx_org_name_uq ON financial_contexts (organization_id, lower(name));

CREATE TABLE membership_context_permissions (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  membership_id UUID NOT NULL,
  context_id UUID NOT NULL,
  permission_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (membership_id, organization_id)
    REFERENCES organization_memberships(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id) ON DELETE CASCADE,
  UNIQUE (membership_id, context_id, permission_code)
);

CREATE TABLE categories (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  parent_id UUID,
  name TEXT NOT NULL,
  nature TEXT NOT NULL CHECK (nature IN ('INCOME', 'EXPENSE')),
  system_code TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (parent_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id)
);

CREATE UNIQUE INDEX cat_root_uq
  ON categories (organization_id, context_id, nature, lower(name))
  WHERE parent_id IS NULL;

CREATE UNIQUE INDEX cat_sub_uq
  ON categories (organization_id, context_id, parent_id, nature, lower(name))
  WHERE parent_id IS NOT NULL;

-- 5. Grupo B (Cotações Cambiais)
CREATE TABLE exchange_rates (
  id UUID PRIMARY KEY,
  organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
  base_currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  quote_currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  rate_date DATE NOT NULL,
  rate NUMERIC(18, 8) NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('BCB_PTAX', 'FRANKFURTER', 'MANUAL')),
  is_fallback_holiday BOOLEAN NOT NULL DEFAULT false,
  effective_from_date DATE,
  created_by_user_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (rate > 0 AND base_currency_code <> quote_currency_code)
);

CREATE UNIQUE INDEX fx_global_uq
  ON exchange_rates (base_currency_code, quote_currency_code, rate_date, source)
  WHERE organization_id IS NULL;

CREATE UNIQUE INDEX fx_org_uq
  ON exchange_rates (organization_id, base_currency_code, quote_currency_code, rate_date)
  WHERE organization_id IS NOT NULL;

-- 6. Grupo C — Núcleo Financeiro (Etapa 2)
CREATE TABLE financial_accounts (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  name TEXT NOT NULL,
  institution TEXT,
  account_type TEXT NOT NULL
    CHECK (account_type IN ('CHECKING', 'SAVINGS', 'DIGITAL_WALLET', 'CASH', 'INVESTMENT', 'OTHER')),
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  initial_balance_minor BIGINT NOT NULL DEFAULT 0,
  initial_balance_date DATE NOT NULL,
  is_liquid BOOLEAN NOT NULL DEFAULT true,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id)
);

CREATE TABLE financial_entries (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  entry_kind TEXT NOT NULL CHECK (entry_kind IN ('INCOME', 'EXPENSE')),
  origin_type TEXT NOT NULL DEFAULT 'MANUAL'
    CHECK (origin_type IN ('MANUAL', 'RECURRENCE', 'COMMITMENT', 'RECONCILIATION')),
  description TEXT NOT NULL,
  notes TEXT,
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  planned_amount_minor BIGINT NOT NULL CHECK (planned_amount_minor >= 0),
  settled_amount_minor BIGINT NOT NULL DEFAULT 0 CHECK (settled_amount_minor >= 0),
  category_id UUID NOT NULL,
  subcategory_id UUID,
  expected_account_id UUID,
  competence_date DATE NOT NULL,
  due_date DATE NOT NULL,
  last_settlement_date DATE,
  status TEXT NOT NULL
    CHECK (status IN ('PLANNED', 'PENDING', 'PARTIALLY_SETTLED', 'SETTLED', 'CANCELLED')),
  dre_eligible BOOLEAN NOT NULL DEFAULT true,
  recurrence_rule_id UUID,
  recurrence_occurrence_key TEXT,
  is_recurrence_override BOOLEAN NOT NULL DEFAULT false,
  commitment_id UUID,
  commitment_installment_no INT,
  annual_cycle_id UUID,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  cancelled_at TIMESTAMPTZ,
  cancelled_by_user_id UUID REFERENCES users(id),
  cancellation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id, context_id),
  UNIQUE (id, organization_id),
  FOREIGN KEY (context_id, organization_id)
    REFERENCES financial_contexts(id, organization_id),
  FOREIGN KEY (category_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id),
  FOREIGN KEY (subcategory_id, organization_id, context_id)
    REFERENCES categories(id, organization_id, context_id),
  FOREIGN KEY (expected_account_id, organization_id, context_id)
    REFERENCES financial_accounts(id, organization_id, context_id)
);

CREATE UNIQUE INDEX entries_rec_idemp_uq
  ON financial_entries (recurrence_rule_id, recurrence_occurrence_key)
  WHERE recurrence_rule_id IS NOT NULL;

CREATE INDEX entries_ctx_comp_idx
  ON financial_entries (organization_id, context_id, competence_date);

CREATE INDEX entries_ctx_due_status_idx
  ON financial_entries (organization_id, context_id, status, due_date);

CREATE TABLE transfers (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id),
  source_context_id UUID NOT NULL,
  target_context_id UUID NOT NULL,
  source_account_id UUID NOT NULL,
  target_account_id UUID NOT NULL,
  source_amount_minor BIGINT NOT NULL CHECK (source_amount_minor > 0),
  source_currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  target_amount_minor BIGINT NOT NULL CHECK (target_amount_minor > 0),
  target_currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  applied_exchange_rate NUMERIC(18, 8) NOT NULL DEFAULT 1 CHECK (applied_exchange_rate > 0),
  exchange_rate_id UUID REFERENCES exchange_rates(id),
  is_custom_rate BOOLEAN NOT NULL DEFAULT false,
  transfer_date DATE NOT NULL,
  is_intercontext BOOLEAN GENERATED ALWAYS AS (source_context_id <> target_context_id) STORED,
  description TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'REVERSED')),
  reversed_at TIMESTAMPTZ,
  reversed_by_user_id UUID REFERENCES users(id),
  reversal_reason TEXT,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (source_account_id, organization_id, source_context_id)
    REFERENCES financial_accounts(id, organization_id, context_id),
  FOREIGN KEY (target_account_id, organization_id, target_context_id)
    REFERENCES financial_accounts(id, organization_id, context_id),
  CHECK (source_account_id <> target_account_id),
  CHECK (source_context_id = target_context_id OR length(btrim(description)) > 0)
);

CREATE TABLE bank_reconciliations (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  account_id UUID NOT NULL,
  reference_date DATE NOT NULL,
  calculated_balance_minor BIGINT NOT NULL,
  reported_balance_minor BIGINT NOT NULL,
  divergence_minor BIGINT NOT NULL,
  impact_mode TEXT NOT NULL
    CHECK (impact_mode IN ('NO_ADJUSTMENT', 'OPERATIONAL', 'PATRIMONIAL_NEUTRAL')),
  justification TEXT NOT NULL CHECK (length(btrim(justification)) > 0),
  created_entry_id UUID,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (account_id, organization_id, context_id)
    REFERENCES financial_accounts(id, organization_id, context_id),
  FOREIGN KEY (created_entry_id, organization_id)
    REFERENCES financial_entries(id, organization_id)
);

CREATE TABLE ledger_movements (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  context_id UUID NOT NULL,
  account_id UUID NOT NULL,
  movement_type TEXT NOT NULL CHECK (movement_type IN (
    'ENTRY_SETTLEMENT',
    'TRANSFER_OUT',
    'TRANSFER_IN',
    'INVOICE_PAYMENT',
    'RECONCILIATION_ADJUSTMENT',
    'REVERSAL'
  )),
  direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  base_amount_minor BIGINT NOT NULL CHECK (base_amount_minor > 0),
  base_currency_code CHAR(3) NOT NULL REFERENCES currencies(code),
  applied_exchange_rate NUMERIC(18, 8) NOT NULL DEFAULT 1,
  movement_date DATE NOT NULL,
  financial_entry_id UUID,
  transfer_id UUID,
  credit_card_payment_id UUID,
  reconciliation_id UUID,
  reverses_movement_id UUID,
  reversed_by_movement_id UUID,
  description TEXT NOT NULL,
  created_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, organization_id),
  FOREIGN KEY (account_id, organization_id, context_id)
    REFERENCES financial_accounts(id, organization_id, context_id),
  FOREIGN KEY (financial_entry_id, organization_id)
    REFERENCES financial_entries(id, organization_id),
  FOREIGN KEY (transfer_id, organization_id)
    REFERENCES transfers(id, organization_id),
  FOREIGN KEY (reconciliation_id, organization_id)
    REFERENCES bank_reconciliations(id, organization_id)
);

CREATE INDEX ledger_acc_date_idx
  ON ledger_movements (organization_id, account_id, movement_date DESC, created_at DESC);

CREATE TABLE entry_attachments (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  financial_entry_id UUID NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
  storage_key TEXT NOT NULL,
  uploaded_by_user_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (financial_entry_id, organization_id)
    REFERENCES financial_entries(id, organization_id) ON DELETE CASCADE
);

-- 7. Grupo D — Auditoria Imutável e Idempotência
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY,
  organization_id UUID,
  context_id UUID,
  actor_user_id UUID REFERENCES users(id),
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  before_state JSONB,
  after_state JSONB,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX audit_org_occurred_idx ON audit_logs (organization_id, occurred_at DESC);

CREATE TABLE idempotency_keys (
  id UUID PRIMARY KEY,
  organization_id UUID NOT NULL,
  actor_user_id UUID NOT NULL,
  idempotency_key TEXT NOT NULL,
  request_method TEXT NOT NULL,
  request_path TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INT NOT NULL,
  response_body JSONB NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, actor_user_id, request_method, request_path, idempotency_key)
);

-- 8. Triggers Append-Only (ADR-006 & Seção 5.4)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and immutable' USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

CREATE OR REPLACE FUNCTION prevent_ledger_movement_mutation() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'ledger_movements is append-only and cannot be deleted' USING ERRCODE = '42501';
  END IF;

  -- Permite exclusivamente preencher reversed_by_movement_id uma única vez (NULL -> UUID)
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
     AND NEW.description IS NOT DISTINCT FROM OLD.description
     AND NEW.created_by_user_id IS NOT DISTINCT FROM OLD.created_by_user_id
     AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
  THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'ledger_movements financial columns are immutable' USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ledger_movements_immutable
  BEFORE UPDATE OR DELETE ON ledger_movements
  FOR EACH ROW EXECUTE FUNCTION prevent_ledger_movement_mutation();

-- 9. Funções SECURITY DEFINER controladas para fluxos pré-tenant
CREATE OR REPLACE FUNCTION lookup_invitation_by_token_hash(p_token_hash TEXT)
RETURNS TABLE (
  id UUID,
  organization_id UUID,
  email TEXT,
  role TEXT,
  context_grants JSONB,
  status TEXT,
  invited_by_user_id UUID,
  expires_at TIMESTAMPTZ
) AS $$
  SELECT i.id, i.organization_id, i.email, i.role, i.context_grants, i.status, i.invited_by_user_id, i.expires_at
  FROM organization_invitations i
  WHERE i.token_hash = p_token_hash
  LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION record_security_audit_log(
  p_id UUID,
  p_organization_id UUID,
  p_context_id UUID,
  p_actor_user_id UUID,
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id TEXT,
  p_metadata JSONB
) RETURNS void AS $$
BEGIN
  INSERT INTO audit_logs (
    id, organization_id, context_id, actor_user_id, action, entity_type, entity_id, metadata
  ) VALUES (
    p_id, p_organization_id, p_context_id, p_actor_user_id, p_action, p_entity_type, p_entity_id, COALESCE(p_metadata, '{}'::jsonb)
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION upsert_global_exchange_rate(
  p_id UUID,
  p_base_currency_code CHAR(3),
  p_quote_currency_code CHAR(3),
  p_rate_date DATE,
  p_rate NUMERIC(18, 8),
  p_source TEXT,
  p_is_fallback_holiday BOOLEAN,
  p_effective_from_date DATE
) RETURNS void AS $$
BEGIN
  IF p_source NOT IN ('BCB_PTAX', 'FRANKFURTER') THEN
    RAISE EXCEPTION 'Only automated provider sources can upsert global rates' USING ERRCODE = '42501';
  END IF;

  INSERT INTO exchange_rates (
    id, organization_id, base_currency_code, quote_currency_code,
    rate_date, rate, source, is_fallback_holiday, effective_from_date
  ) VALUES (
    p_id, NULL, p_base_currency_code, p_quote_currency_code,
    p_rate_date, p_rate, p_source, p_is_fallback_holiday, p_effective_from_date
  )
  ON CONFLICT (base_currency_code, quote_currency_code, rate_date, source)
  WHERE organization_id IS NULL
  DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 10. Row-Level Security (RLS) Fail-Closed em todas as tabelas de tenant
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
CREATE POLICY organizations_select_policy ON organizations
  FOR SELECT USING (
    id = app_current_org_id()
    OR EXISTS (
      SELECT 1 FROM organization_memberships m
      WHERE m.organization_id = organizations.id
        AND m.user_id = app_current_user_id()
        AND m.status = 'ACTIVE'
    )
  );
CREATE POLICY organizations_insert_policy ON organizations
  FOR INSERT WITH CHECK (id = app_current_org_id() AND owner_user_id = app_current_user_id());
CREATE POLICY organizations_update_policy ON organizations
  FOR UPDATE USING (id = app_current_org_id()) WITH CHECK (id = app_current_org_id());

ALTER TABLE organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_memberships FORCE ROW LEVEL SECURITY;
CREATE POLICY memberships_select_policy ON organization_memberships
  FOR SELECT USING (
    organization_id = app_current_org_id()
    OR user_id = app_current_user_id()
  );
CREATE POLICY memberships_insert_policy ON organization_memberships
  FOR INSERT WITH CHECK (organization_id = app_current_org_id());
CREATE POLICY memberships_update_policy ON organization_memberships
  FOR UPDATE USING (organization_id = app_current_org_id()) WITH CHECK (organization_id = app_current_org_id());
CREATE POLICY memberships_delete_policy ON organization_memberships
  FOR DELETE USING (organization_id = app_current_org_id());

-- Políticas estritas padrão (organization_id = app_current_org_id())
ALTER TABLE organization_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organization_invitations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON organization_invitations
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE financial_contexts ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_contexts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON financial_contexts
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE membership_context_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE membership_context_permissions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON membership_context_permissions
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON categories
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE exchange_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE exchange_rates FORCE ROW LEVEL SECURITY;
CREATE POLICY exchange_rates_select_policy ON exchange_rates
  FOR SELECT USING (organization_id IS NULL OR organization_id = app_current_org_id());
CREATE POLICY exchange_rates_write_policy ON exchange_rates
  FOR ALL USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE financial_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON financial_accounts
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE financial_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE financial_entries FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON financial_entries
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE transfers FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON transfers
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE bank_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE bank_reconciliations FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON bank_reconciliations
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE ledger_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_movements FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON ledger_movements
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE entry_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE entry_attachments FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON entry_attachments
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
CREATE POLICY audit_logs_select_policy ON audit_logs
  FOR SELECT USING (organization_id = app_current_org_id());
CREATE POLICY audit_logs_insert_policy ON audit_logs
  FOR INSERT WITH CHECK (organization_id = app_current_org_id());

ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_keys FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation_policy ON idempotency_keys
  USING (organization_id = app_current_org_id())
  WITH CHECK (organization_id = app_current_org_id());

-- 11. Permissões estritas para finance_app
GRANT USAGE ON SCHEMA public TO finance_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO finance_app;
GRANT EXECUTE ON FUNCTION app_current_org_id() TO finance_app;
GRANT EXECUTE ON FUNCTION app_current_user_id() TO finance_app;
GRANT EXECUTE ON FUNCTION lookup_invitation_by_token_hash(TEXT) TO finance_app;
GRANT EXECUTE ON FUNCTION record_security_audit_log(UUID, UUID, UUID, UUID, TEXT, TEXT, TEXT, JSONB) TO finance_app;
GRANT EXECUTE ON FUNCTION upsert_global_exchange_rate(UUID, CHAR(3), CHAR(3), DATE, NUMERIC(18, 8), TEXT, BOOLEAN, DATE) TO finance_app;

-- Restrições físicas append-only (Seção 5.4)
REVOKE UPDATE, DELETE ON audit_logs FROM finance_app;
REVOKE DELETE ON ledger_movements FROM finance_app;

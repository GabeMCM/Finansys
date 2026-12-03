-- ============================================================================
-- Migration 0006: TASK-006 Hardening, Fluxo 100% Sem E-mail e Códigos Pessoais
-- ============================================================================

-- 1. Extensão em users para senha temporária e troca obrigatória no 1º acesso
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS temporary_password_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS temporary_password_issued_by_user_id UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS temporary_password_org_id UUID REFERENCES organizations(id);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_temp_pass_flag_chk'
  ) THEN
    ALTER TABLE users
      ADD CONSTRAINT users_temp_pass_flag_chk CHECK (
        temporary_password_expires_at IS NULL OR must_change_password = true
      );
  END IF;
END $$;

-- 2. Rastreabilidade de origem em password_reset_tokens + RLS fail-closed
ALTER TABLE password_reset_tokens
  ADD COLUMN IF NOT EXISTS issued_by_user_id UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS issued_organization_id UUID REFERENCES organizations(id),
  ADD COLUMN IF NOT EXISTS issue_source TEXT NOT NULL DEFAULT 'ADMIN_LINK';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'password_reset_tokens_source_chk'
  ) THEN
    ALTER TABLE password_reset_tokens
      ADD CONSTRAINT password_reset_tokens_source_chk
      CHECK (issue_source IN ('ADMIN_LINK', 'LOCAL_CLI'));
  END IF;
END $$;

ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_reset_tokens FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS password_reset_tokens_policy ON password_reset_tokens;
CREATE POLICY password_reset_tokens_policy ON password_reset_tokens
  USING (
    user_id = app_current_user_id()
    OR issued_organization_id = app_current_org_id()
  )
  WITH CHECK (
    user_id = app_current_user_id()
    OR issued_organization_id = app_current_org_id()
  );

CREATE OR REPLACE FUNCTION lookup_password_reset_by_token_hash(p_token_hash TEXT)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  issued_organization_id UUID,
  issue_source TEXT,
  expires_at TIMESTAMPTZ,
  used_at TIMESTAMPTZ
) AS $$
  SELECT p.id, p.user_id, p.issued_organization_id, p.issue_source, p.expires_at, p.used_at
  FROM password_reset_tokens p
  WHERE p.token_hash = p_token_hash
  LIMIT 1;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

GRANT EXECUTE ON FUNCTION lookup_password_reset_by_token_hash(TEXT) TO finance_app;

-- 3. Nova tabela user_recovery_codes sob PostgreSQL 18 RLS Fail-Closed + REVOKE DELETE
CREATE TABLE IF NOT EXISTS user_recovery_codes (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  batch_id UUID NOT NULL,
  code_hash TEXT NOT NULL,
  used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS user_recovery_codes_user_hash_uq
  ON user_recovery_codes (user_id, code_hash);

CREATE INDEX IF NOT EXISTS user_recovery_codes_active_idx
  ON user_recovery_codes (user_id)
  WHERE used_at IS NULL AND revoked_at IS NULL;

ALTER TABLE user_recovery_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_recovery_codes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_recovery_codes_self_policy ON user_recovery_codes;
CREATE POLICY user_recovery_codes_self_policy ON user_recovery_codes
  USING (user_id = app_current_user_id())
  WITH CHECK (user_id = app_current_user_id());

GRANT SELECT, INSERT, UPDATE ON user_recovery_codes TO finance_app;
REVOKE DELETE ON user_recovery_codes FROM finance_app;

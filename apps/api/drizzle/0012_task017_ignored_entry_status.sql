-- ============================================================================
-- Stage 13 (TASK-017): Status IGNORED para Previsões que Não Ocorreram
-- Decisões: PD-01=A, PD-04=A, PD-06=B (entry:ignore)
-- Preserva integralmente as 35 tabelas RLS sem alterações em policies/grants.
-- ============================================================================

-- 1. Novas colunas aditivas em financial_entries
ALTER TABLE financial_entries
  ADD COLUMN IF NOT EXISTS ignored_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS ignored_by_user_id UUID REFERENCES users(id),
  ADD COLUMN IF NOT EXISTS ignored_reason TEXT,
  ADD COLUMN IF NOT EXISTS status_before_ignore TEXT;

-- 2. Substituição segura do CHECK inline de status + constraint de consistência
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'financial_entries'
      AND c.contype = 'c'
      AND (
        c.conname IN ('financial_entries_status_check', 'financial_entries_status_chk')
        OR (
          pg_get_constraintdef(c.oid) LIKE '%status%'
          AND pg_get_constraintdef(c.oid) LIKE '%CANCELLED%'
        )
      )
  LOOP
    EXECUTE format('ALTER TABLE financial_entries DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;
END $$;

ALTER TABLE financial_entries
  DROP CONSTRAINT IF EXISTS financial_entries_ignored_consistency_chk;

ALTER TABLE financial_entries
  ADD CONSTRAINT financial_entries_status_chk
    CHECK (status IN ('PLANNED', 'PENDING', 'PARTIALLY_SETTLED', 'SETTLED', 'CANCELLED', 'IGNORED')),
  ADD CONSTRAINT financial_entries_ignored_consistency_chk
    CHECK (
      (
        status <> 'IGNORED'
        AND status_before_ignore IS NULL
        AND ignored_at IS NULL
        AND ignored_by_user_id IS NULL
        AND ignored_reason IS NULL
      )
      OR (
        status = 'IGNORED'
        AND status_before_ignore IN ('PLANNED', 'PENDING')
        AND settled_amount_minor = 0
        AND ignored_at IS NOT NULL
        AND ignored_by_user_id IS NOT NULL
        AND (ignored_reason IS NULL OR char_length(ignored_reason) <= 500)
      )
    );

-- 3. Recriação dos 5 índices parciais SQL excluindo 'CANCELLED' e 'IGNORED'
-- Nota: entries_rec_idemp_uq permanece intencionalmente sem filtro de status!
DROP INDEX IF EXISTS entries_ctx_cost_comp_idx;
CREATE INDEX entries_ctx_cost_comp_idx
  ON financial_entries (organization_id, context_id, competence_date, status)
  WHERE status NOT IN ('CANCELLED', 'IGNORED');

DROP INDEX IF EXISTS entries_idx_base_entry_idx;
CREATE INDEX entries_idx_base_entry_idx
  ON financial_entries (organization_id, context_id, index_base_entry_id)
  WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status NOT IN ('CANCELLED', 'IGNORED');

DROP INDEX IF EXISTS entries_idx_base_rule_comp_idx;
CREATE INDEX entries_idx_base_rule_comp_idx
  ON financial_entries (organization_id, context_id, index_base_recurrence_rule_id, competence_date)
  WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status NOT IN ('CANCELLED', 'IGNORED');

DROP INDEX IF EXISTS entries_idx_base_cat_comp_idx;
CREATE INDEX entries_idx_base_cat_comp_idx
  ON financial_entries (organization_id, context_id, index_base_category_id, competence_date)
  WHERE amount_mode = 'PERCENTAGE_OF_REVENUE' AND status NOT IN ('CANCELLED', 'IGNORED');

DROP INDEX IF EXISTS entries_subcat_month_lookup_idx;
CREATE INDEX entries_subcat_month_lookup_idx
  ON financial_entries (organization_id, context_id, entry_kind, subcategory_id, competence_date)
  WHERE subcategory_id IS NOT NULL AND status NOT IN ('CANCELLED', 'IGNORED');

-- Novo índice parcial para lookup rápido de ocorrências ignoradas em recorrências
CREATE INDEX IF NOT EXISTS entries_ctx_rec_ignored_idx
  ON financial_entries (organization_id, context_id, recurrence_rule_id, competence_date)
  WHERE status = 'IGNORED' AND recurrence_rule_id IS NOT NULL;

-- 4. Backfill idempotente da permissão RBAC entry:ignore (PD-06 = B)
-- MANAGER e OPERATOR recebem em contextos onde já possuem entry:settle ou entry:cancel.
-- CUSTOM recebe apenas onde já possui entry:cancel. VIEWER nunca recebe.
INSERT INTO membership_context_permissions (
  id, organization_id, membership_id, context_id, permission_code
)
SELECT
  gen_random_uuid(),
  mcp.organization_id,
  mcp.membership_id,
  mcp.context_id,
  'entry:ignore'
FROM membership_context_permissions mcp
JOIN organization_memberships om
  ON om.id = mcp.membership_id
 AND om.organization_id = mcp.organization_id
WHERE (
    (om.role IN ('MANAGER', 'OPERATOR') AND mcp.permission_code IN ('entry:settle', 'entry:cancel'))
    OR (om.role = 'CUSTOM' AND mcp.permission_code = 'entry:cancel')
  )
GROUP BY mcp.organization_id, mcp.membership_id, mcp.context_id
ON CONFLICT (membership_id, context_id, permission_code) DO NOTHING;

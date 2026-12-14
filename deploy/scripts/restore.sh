#!/bin/sh
set -eu

SNAP_DIR=""
TARGET_DB_URL=""
ATTACHMENTS_DIR=""

while [ $# -gt 0 ]; do
  case "$1" in
    --snapshot-dir)
      SNAP_DIR="$2"
      shift 2
      ;;
    --target-db-url)
      TARGET_DB_URL="$2"
      shift 2
      ;;
    --attachments-dir)
      ATTACHMENTS_DIR="$2"
      shift 2
      ;;
    *)
      echo "Argumento desconhecido: $1" >&2
      echo "Uso: restore.sh --snapshot-dir <dir> --target-db-url <postgres_url> [--attachments-dir <dir>]" >&2
      exit 1
      ;;
  esac
done

if [ -z "$SNAP_DIR" ] || [ -z "$TARGET_DB_URL" ]; then
  echo "Uso: restore.sh --snapshot-dir <dir> --target-db-url <postgres_url> [--attachments-dir <dir>]" >&2
  exit 1
fi

if [ ! -f "$SNAP_DIR/SHA256SUMS" ] || [ ! -f "$SNAP_DIR/database.dump" ]; then
  echo "[restore] ERRO: Snapshot inválido em $SNAP_DIR." >&2
  exit 1
fi

echo "[restore] Validando integridade SHA-256 em $SNAP_DIR..."
(
  cd "$SNAP_DIR"
  sha256sum -c SHA256SUMS
)

echo "[restore] Garantindo existência da role finance_app no cluster de destino..."
psql -X "$TARGET_DB_URL" -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'finance_app') THEN
    CREATE ROLE finance_app NOINHERIT NOLOGIN;
  END IF;
END $$;
SQL

echo "[restore] Restaurando dump PostgreSQL..."
pg_restore \
  --clean \
  --if-exists \
  --no-owner \
  -d "$TARGET_DB_URL" \
  "$SNAP_DIR/database.dump"

if [ -n "$ATTACHMENTS_DIR" ] && [ -f "$SNAP_DIR/attachments.tar.gz" ]; then
  echo "[restore] Restaurando anexos em $ATTACHMENTS_DIR..."
  mkdir -p "$ATTACHMENTS_DIR"
  tar -xzf "$SNAP_DIR/attachments.tar.gz" -C "$ATTACHMENTS_DIR"
fi

echo "[restore] Executando verificações pós-restore (RLS fail-closed + privilégios finance_app + integridade)..."
psql -X "$TARGET_DB_URL" -v ON_ERROR_STOP=1 <<'SQL'
DO $$
DECLARE
  v_bypass BOOLEAN;
  v_super BOOLEAN;
  v_expected_count INT := 35;
  v_enforced_count INT;
  v_missing_rls INT;
  v_tbl TEXT;
BEGIN
  SELECT rolbypassrls, rolsuper INTO v_bypass, v_super
  FROM pg_roles WHERE rolname = 'finance_app';

  IF v_bypass IS TRUE OR v_super IS TRUE THEN
    RAISE EXCEPTION 'FALHA DE SEGURANÇA: finance_app possui BYPASSRLS ou SUPERUSER!';
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE c.relrowsecurity IS NOT TRUE OR c.relforcerowsecurity IS NOT TRUE),
    COUNT(*) FILTER (WHERE c.relrowsecurity IS TRUE AND c.relforcerowsecurity IS TRUE)
  INTO v_missing_rls, v_enforced_count
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN (
      'organizations', 'organization_memberships', 'organization_invitations',
      'financial_contexts', 'membership_context_permissions', 'categories',
      'exchange_rates', 'financial_accounts', 'financial_entries',
      'transfers', 'bank_reconciliations', 'ledger_movements',
      'entry_attachments', 'audit_logs', 'idempotency_keys',
      'recurrence_rules', 'annual_cycles', 'financial_commitments',
      'annual_budget_items', 'annual_budget_item_months',
      'what_if_simulations', 'what_if_adjustments',
      'financial_reserves', 'reserve_schedules', 'reserve_movements',
      'credit_cards', 'credit_card_invoices', 'credit_card_purchases',
      'credit_card_invoice_items', 'credit_card_payments',
      'cost_centers', 'password_reset_tokens', 'user_recovery_codes',
      'indexed_expense_divergences', 'account_payment_methods'
    );

  IF v_missing_rls > 0 OR v_enforced_count <> v_expected_count THEN
    RAISE EXCEPTION 'FALHA DE SEGURANÇA: RLS/FORCE ROW LEVEL SECURITY ausente ou tabela faltando (missing=%, enforced=%/%).', v_missing_rls, v_enforced_count, v_expected_count;
  END IF;

  FOREACH v_tbl IN ARRAY ARRAY[
    'organizations', 'users', 'financial_contexts', 'financial_entries',
    'ledger_movements', 'financial_reserves', 'credit_cards', 'cost_centers',
    'user_recovery_codes', 'audit_logs', 'indexed_expense_divergences',
    'account_payment_methods'
  ] LOOP
    IF NOT has_table_privilege('finance_app', v_tbl, 'SELECT') THEN
      RAISE EXCEPTION 'FALHA DE PERMISSÃO: finance_app sem privilégio SELECT em % após restore!', v_tbl;
    END IF;
  END LOOP;

  FOREACH v_tbl IN ARRAY ARRAY[
    'audit_logs', 'ledger_movements', 'reserve_movements',
    'credit_card_payments', 'user_recovery_codes', 'indexed_expense_divergences'
  ] LOOP
    IF has_table_privilege('finance_app', v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'FALHA DE SEGURANÇA: finance_app mantém privilégio DELETE em % após restore!', v_tbl;
    END IF;
  END LOOP;

  IF has_table_privilege('finance_app', 'audit_logs', 'UPDATE') THEN
    RAISE EXCEPTION 'FALHA DE SEGURANÇA: finance_app mantém privilégio UPDATE em audit_logs após restore!';
  END IF;
END $$;

SELECT
  (SELECT COUNT(*) FROM organizations) AS organizations_count,
  (SELECT COUNT(*) FROM ledger_movements) AS ledger_movements_count;
SQL

echo "[restore] Restauração concluída e validada com sucesso."

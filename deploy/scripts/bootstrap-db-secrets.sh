#!/bin/sh
set -eu

if [ -z "${POSTGRES_APP_PASSWORD:-}" ]; then
  echo "[bootstrap-db-secrets] ERRO: POSTGRES_APP_PASSWORD não definido." >&2
  exit 1
fi

if [ "${#POSTGRES_APP_PASSWORD}" -lt 16 ]; then
  echo "[bootstrap-db-secrets] ERRO: POSTGRES_APP_PASSWORD deve ter ao menos 16 caracteres." >&2
  exit 1
fi

TARGET_ADMIN_URL="${ADMIN_DATABASE_URL:-${DATABASE_URL:-}}"
if [ -z "$TARGET_ADMIN_URL" ]; then
  echo "[bootstrap-db-secrets] ERRO: ADMIN_DATABASE_URL ou DATABASE_URL é obrigatório." >&2
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "[bootstrap-db-secrets] ERRO: psql não encontrado neste container; postgresql-client é obrigatório para rotacionar a senha de finance_app." >&2
  exit 1
fi

# Passa a senha via variável psql (-v) para não expor credencial em SQL versionado ou histórico
psql -X "$TARGET_ADMIN_URL" -v ON_ERROR_STOP=1 -v app_pass="$POSTGRES_APP_PASSWORD" <<'SQL'
SELECT format('ALTER ROLE finance_app WITH LOGIN PASSWORD %L', :'app_pass') \gexec
SQL

echo "[bootstrap-db-secrets] Senha da role finance_app rotacionada com sucesso."

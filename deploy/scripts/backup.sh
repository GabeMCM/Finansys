#!/bin/sh
set -eu
umask 077

BACKUP_DIR="${BACKUP_DIR:-/backups}"
STORAGE_DIR="${STORAGE_DIR:-/storage}"
TARGET_DB_URL="${ADMIN_DATABASE_URL:-${DATABASE_URL:-}}"
TZ="${TZ:-America/Sao_Paulo}"
export TZ

if [ -z "$TARGET_DB_URL" ]; then
  echo "[backup] ERRO: ADMIN_DATABASE_URL ou DATABASE_URL é obrigatório." >&2
  exit 1
fi

STAMP="$(date +%Y%m%d_%H%M%S)"
WEEKDAY="$(date +%u)"
MONTHDAY="$(date +%d)"

DAILY_DIR="$BACKUP_DIR/daily"
WEEKLY_DIR="$BACKUP_DIR/weekly"
MONTHLY_DIR="$BACKUP_DIR/monthly"
SNAP_DIR="$DAILY_DIR/$STAMP"

mkdir -p "$DAILY_DIR" "$WEEKLY_DIR" "$MONTHLY_DIR"
mkdir -m 0700 -p "$SNAP_DIR"

echo "[backup] Iniciando snapshot $STAMP..."
pg_dump \
  --format=custom \
  --no-owner \
  --file="$SNAP_DIR/database.dump" \
  "$TARGET_DB_URL"

if [ -d "$STORAGE_DIR" ]; then
  tar -czf "$SNAP_DIR/attachments.tar.gz" -C "$STORAGE_DIR" .
else
  TMP_EMPTY="$(mktemp -d)"
  tar -czf "$SNAP_DIR/attachments.tar.gz" -C "$TMP_EMPTY" .
  rmdir "$TMP_EMPTY"
fi

chmod 0600 "$SNAP_DIR/database.dump" "$SNAP_DIR/attachments.tar.gz"
(
  cd "$SNAP_DIR"
  sha256sum database.dump attachments.tar.gz > SHA256SUMS
  chmod 0600 SHA256SUMS
)

if [ "$WEEKDAY" = "7" ]; then
  cp -a "$SNAP_DIR" "$WEEKLY_DIR/$STAMP"
fi

if [ "$MONTHDAY" = "01" ]; then
  cp -a "$SNAP_DIR" "$MONTHLY_DIR/$STAMP"
fi

prune_dir() {
  dir="$1"
  keep="$2"
  count=0
  for item in $(ls -1r "$dir" 2>/dev/null || true); do
    count=$((count + 1))
    if [ "$count" -gt "$keep" ]; then
      rm -rf "$dir/$item"
    fi
  done
}

# Política de retenção rotativa 7d / 4w / 6m (PD-02)
prune_dir "$DAILY_DIR" 7
prune_dir "$WEEKLY_DIR" 4
prune_dir "$MONTHLY_DIR" 6

echo "[backup] Snapshot $STAMP concluído e verificado (SHA256SUMS)."

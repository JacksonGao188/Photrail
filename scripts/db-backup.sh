#!/usr/bin/env bash
# 备份 PostgreSQL 到宿主机的 backups/ 目录（gzip 压缩）。
# 备份文件在 Docker 数据卷之外，Docker Desktop 重置或重装也不会丢。
# 用法：./scripts/db-backup.sh [保留份数]
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./docker-env.sh
source "$SCRIPT_DIR/docker-env.sh"

ensure_docker

PG_USER="${POSTGRES_USER:-photrail}"
PG_DB="${POSTGRES_DB:-photrail}"
CONTAINER="photrail-postgres"
KEEP="${1:-${BACKUP_KEEP:-14}}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups}"

case "$KEEP" in
  '' | *[!0-9]*)
    echo "✗ 保留份数必须是数字：$KEEP" >&2
    exit 1
    ;;
esac

if ! "$DOCKER" inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null | grep -q true; then
  echo "✗ $CONTAINER 未运行，请先执行 ./scripts/infra-up.sh" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET="$BACKUP_DIR/photrail-$STAMP.sql.gz"

echo "→ 正在备份数据库 ${PG_DB}…"
"$DOCKER" exec "$CONTAINER" pg_dump -U "$PG_USER" -d "$PG_DB" --no-owner --no-privileges |
  gzip >"$TARGET"

# 校验：文件非空且 gzip 完整，避免留下损坏的备份。
if [ ! -s "$TARGET" ] || ! gzip -t "$TARGET" 2>/dev/null; then
  echo "✗ 备份文件无效，已删除：$TARGET" >&2
  rm -f "$TARGET"
  exit 1
fi

echo "✓ 已备份：${TARGET}（$(du -h "$TARGET" | cut -f1)）"

# 只保留最近 N 份。
ls -1t "$BACKUP_DIR"/photrail-*.sql.gz 2>/dev/null | tail -n +$((KEEP + 1)) |
  while IFS= read -r old; do
    rm -f "$old"
    echo "  已清理旧备份：$(basename "$old")"
  done

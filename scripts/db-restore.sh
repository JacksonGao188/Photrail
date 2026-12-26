#!/usr/bin/env bash
# 从 backups/ 的备份恢复 PostgreSQL。
# 用法：./scripts/db-restore.sh [备份文件] --force
#   不带文件参数时使用最新一份备份。
#   恢复会先断开连接、删除并重建数据库，因此必须显式传入 --force。
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./docker-env.sh
source "$SCRIPT_DIR/docker-env.sh"

ensure_docker

PG_USER="${POSTGRES_USER:-photrail}"
PG_DB="${POSTGRES_DB:-photrail}"
CONTAINER="photrail-postgres"
FORCE=""
FILE=""

for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    -h | --help)
      echo "用法：$0 [备份文件] --force"
      exit 0
      ;;
    -*)
      echo "✗ 未知参数：$arg" >&2
      exit 1
      ;;
    *) FILE="$arg" ;;
  esac
done

if [ -z "$FILE" ]; then
  FILE="$(ls -1t "$ROOT_DIR"/backups/photrail-*.sql.gz 2>/dev/null | head -1 || true)"
fi
if [ -z "$FILE" ] || [ ! -f "$FILE" ]; then
  echo "✗ 找不到备份文件。先运行 ./scripts/db-backup.sh，或传入文件路径。" >&2
  exit 1
fi

if ! "$DOCKER" inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null | grep -q true; then
  echo "✗ $CONTAINER 未运行，请先执行 ./scripts/infra-up.sh" >&2
  exit 1
fi

if [ -z "$FORCE" ]; then
  echo "将用 $(basename "$FILE") 覆盖数据库 ${PG_DB}，当前数据会全部删除。"
  echo "确认无误后加 --force 重新执行。"
  exit 1
fi

echo "→ 正在恢复 ${PG_DB}…"

# 断开 API 等仍连接着该库的客户端，否则 dropdb 会失败。
"$DOCKER" exec "$CONTAINER" psql -U "$PG_USER" -d postgres -v ON_ERROR_STOP=1 \
  -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$PG_DB' AND pid <> pg_backend_pid();" \
  >/dev/null

"$DOCKER" exec "$CONTAINER" dropdb -U "$PG_USER" --if-exists "$PG_DB"
"$DOCKER" exec "$CONTAINER" createdb -U "$PG_USER" "$PG_DB"

gzip -dc "$FILE" |
  "$DOCKER" exec -i "$CONTAINER" psql -U "$PG_USER" -d "$PG_DB" -v ON_ERROR_STOP=1 \
    >/dev/null

echo "✓ 已从 $(basename "$FILE") 恢复。请重启 API 进程以重新建立连接。"

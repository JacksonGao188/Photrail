#!/usr/bin/env bash
# 数据由 API 启动时自动迁移 + 幂等播种；此脚本用于确认服务与数据状态。
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

source "$SCRIPT_DIR/docker-env.sh"
source "$SCRIPT_DIR/go-env.sh"
ensure_docker

echo "→ 等待 PostgreSQL…"
for _ in $(seq 1 30); do
  if "$DOCKER" exec photrail-postgres pg_isready -U "${POSTGRES_USER:-photrail}" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "→ 景点 / 演示数据统计："
"$DOCKER" exec -e PGPASSWORD="${POSTGRES_PASSWORD:-photrail_dev}" photrail-postgres \
  psql -U "${POSTGRES_USER:-photrail}" -d "${POSTGRES_DB:-photrail}" -c \
  "SELECT 'users' AS table, count(*) FROM users
   UNION ALL SELECT 'pois', count(*) FROM pois
   UNION ALL SELECT 'posts', count(*) FROM posts
   UNION ALL SELECT 'guides', count(*) FROM guides;"

echo ""
echo "提示：数据会在 API 首次启动时自动播种。"
echo "若需重置：./scripts/infra-down.sh --volumes && ./scripts/infra-up.sh"

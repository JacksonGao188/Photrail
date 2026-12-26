#!/usr/bin/env bash
# 启动本地 PostgreSQL / Redis / MinIO，并等待健康检查通过。
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./docker-env.sh
source "$SCRIPT_DIR/docker-env.sh"

ensure_docker
echo "→ 启动基础设施容器…"
compose up -d

wait_healthy() {
  local name="$1" attempts="${2:-60}"
  for _ in $(seq 1 "$attempts"); do
    local status
    status="$("$DOCKER" inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$name" 2>/dev/null || echo "missing")"
    if [ "$status" = "healthy" ] || [ "$status" = "running" ]; then
      echo "✓ $name: $status"
      return 0
    fi
    sleep 2
  done
  echo "✗ $name 未能就绪" >&2
  return 1
}

wait_healthy photrail-postgres
wait_healthy photrail-redis

echo ""
echo "基础设施已就绪："
echo "  PostgreSQL  postgres://${POSTGRES_USER:-photrail}:${POSTGRES_PASSWORD:-photrail_dev}@localhost:5433/${POSTGRES_DB:-photrail}"
echo "  Redis       ${REDIS_URL:-redis://localhost:6380/0}"
echo "  媒体存储    本地磁盘 apps/api/uploads（MinIO 可选：docker compose --profile s3 up -d）"

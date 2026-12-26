#!/usr/bin/env bash
# 一键启动开发环境：基础设施 → Go API → Vite Web
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

# shellcheck source=./go-env.sh
source "$SCRIPT_DIR/go-env.sh"

if [ ! -f .env ]; then
  cp .env.example .env
  echo "✓ 已从 .env.example 生成 .env"
fi

if ! command -v go >/dev/null 2>&1; then
  echo "✗ 未找到 Go，请先运行 ./scripts/bootstrap.sh" >&2
  exit 1
fi

"$SCRIPT_DIR/infra-up.sh"

if [ ! -d node_modules ]; then
  echo "→ 安装前端依赖…"
  pnpm install
fi

cleanup() {
  echo ""
  echo "→ 正在停止 API 与 Web…"
  kill "$API_PID" "$WEB_PID" 2>/dev/null || true
  wait "$API_PID" "$WEB_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "→ 启动 Go API (:8080)…"
( cd apps/api && go run ./cmd/server ) &
API_PID=$!

sleep 1

echo "→ 启动 React Web (:5173)…"
pnpm --filter @photrail/web dev &
WEB_PID=$!

echo ""
echo "──────────────────────────────────────────"
echo "  影迹 Photrail 正在运行"
echo "  Web  http://localhost:5173"
echo "  API  http://localhost:8080/api/health"
echo "  数据库（Docker）PostgreSQL :5433 · Redis :6380 · 媒体：本地磁盘"
echo "  演示账号  traveler@photrail.app / demo1234"
echo "──────────────────────────────────────────"

wait "$API_PID" "$WEB_PID"

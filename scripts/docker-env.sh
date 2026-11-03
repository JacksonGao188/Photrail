#!/usr/bin/env bash
# 统一解析 Docker CLI：优先使用可用的 docker，其次回退到 Docker Desktop / OrbStack 内置 CLI。
# 被其他脚本 source，不要直接执行。

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ -f "$ROOT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  . "$ROOT_DIR/.env"
  set +a
fi

DOCKER_CANDIDATES=(
  "docker"
  "/Applications/Docker.app/Contents/Resources/bin/docker"
  "/usr/local/bin/docker"
  "/opt/homebrew/bin/docker"
  "/Applications/OrbStack.app/Contents/MacOS/xbin/docker"
)

docker_works() {
  "$1" info >/dev/null 2>&1
}

DOCKER=""
for candidate in "${DOCKER_CANDIDATES[@]}"; do
  if command -v "$candidate" >/dev/null 2>&1; then
    if docker_works "$candidate"; then
      DOCKER="$candidate"
      break
    fi
  fi
done

wait_for_docker() {
  local attempts="${1:-45}"
  for _ in $(seq 1 "$attempts"); do
    for candidate in "${DOCKER_CANDIDATES[@]}"; do
      if command -v "$candidate" >/dev/null 2>&1 && docker_works "$candidate"; then
        DOCKER="$candidate"
        return 0
      fi
    done
    sleep 2
  done
  return 1
}

ensure_docker() {
  if [ -n "$DOCKER" ]; then
    return 0
  fi
  echo "→ Docker 未运行，正在启动 Docker Desktop…"
  open -a Docker >/dev/null 2>&1 || true
  if ! wait_for_docker 60; then
    echo "✗ 无法连接 Docker 守护进程。请手动启动 Docker Desktop 后重试。" >&2
    exit 1
  fi
  echo "✓ Docker 已就绪：$DOCKER"
}

compose() {
  ensure_docker
  "$DOCKER" compose -f "$ROOT_DIR/docker-compose.yml" "$@"
}

export ROOT_DIR DOCKER

#!/usr/bin/env bash
# 停止基础设施。传入 --volumes 可同时清空数据卷（危险操作）。
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=./docker-env.sh
source "$SCRIPT_DIR/docker-env.sh"

if [ "${1:-}" = "--volumes" ]; then
  echo "⚠️  正在停止并删除数据卷…"
  compose down -v --remove-orphans
else
  compose down --remove-orphans
fi
echo "✓ 基础设施已停止"

#!/usr/bin/env bash
# 全新环境初始化：依赖安装 → 基础设施 → 构建校验。
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

echo "==> 影迹 Photrail 环境初始化"

# 1. Go
# shellcheck source=./go-env.sh
source "$SCRIPT_DIR/go-env.sh"
if ! command -v go >/dev/null 2>&1; then
  echo "→ 未检测到 Go，安装官方工具链到 ~/.local/go…"
  "$SCRIPT_DIR/install-go.sh"
  source "$SCRIPT_DIR/go-env.sh"
fi
echo "✓ Go $(go version | awk '{print $3}')"

# 2. Node / pnpm
if ! command -v pnpm >/dev/null 2>&1; then
  echo "→ 安装 pnpm…"
  corepack enable
  corepack prepare pnpm@10.32.1 --activate
fi
echo "✓ pnpm $(pnpm -v)"

# 3. env
if [ ! -f .env ]; then
  cp .env.example .env
  echo "✓ 生成 .env"
fi

# 4. 基础设施
"$SCRIPT_DIR/infra-up.sh"

# 5. 依赖
echo "→ 安装 workspace 依赖…"
pnpm install

# 6. 构建
echo "→ 校验 Go 构建…"
( cd apps/api && go mod download && go build ./... )

echo "→ 校验前端构建…"
pnpm --filter @photrail/web build

echo ""
echo "✅ 初始化完成。运行 pnpm dev 启动应用。"
echo "   演示账号 traveler@photrail.app / demo1234"

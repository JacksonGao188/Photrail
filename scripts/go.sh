#!/usr/bin/env bash
# Go 命令包装器，确保在 npm/pnpm 脚本中也能找到工具链。
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/go-env.sh"
exec go "$@"

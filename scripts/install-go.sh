#!/usr/bin/env bash
# 将官方 Go 工具链安装到 ~/.local/go（无需 sudo / Homebrew）。
set -euo pipefail

VERSION="${GO_VERSION:-1.24.5}"
OS="$(uname -s | tr '[:upper:]' '[:lower:]')"
ARCH="$(uname -m)"
case "$ARCH" in
  arm64|aarch64) ARCH="arm64" ;;
  x86_64|amd64) ARCH="amd64" ;;
  *) echo "不支持的架构：$ARCH" >&2; exit 1 ;;
esac

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT
URL="https://go.dev/dl/go${VERSION}.${OS}-${ARCH}.tar.gz"

echo "→ 下载 $URL"
curl -fL --progress-bar -o "$TMP_DIR/go.tar.gz" "$URL"

mkdir -p "$HOME/.local" "$HOME/.local/bin"
rm -rf "$HOME/.local/go"
tar -C "$HOME/.local" -xzf "$TMP_DIR/go.tar.gz"
ln -sf "$HOME/.local/go/bin/go" "$HOME/.local/bin/go"
ln -sf "$HOME/.local/go/bin/gofmt" "$HOME/.local/bin/gofmt"

echo "✓ Go 已安装：$("$HOME/.local/go/bin/go" version)"
echo "  如需全局使用，请将 ~/.local/bin 加入 PATH。"

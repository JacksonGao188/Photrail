#!/usr/bin/env bash
# 定位 Go 工具链：优先 PATH，其次用户目录 / 系统目录 / Homebrew。
# 用法：source scripts/go-env.sh

for _go_dir in "$HOME/.local/go/bin" "$HOME/.local/bin" /usr/local/go/bin /opt/homebrew/bin /usr/local/bin; do
  if [ -x "$_go_dir/go" ]; then
    case ":$PATH:" in
      *":$_go_dir:"*) ;;
      *) PATH="$_go_dir:$PATH" ;;
    esac
  fi
done
export PATH
unset _go_dir

# 国内网络访问 proxy.golang.org 常超时，默认使用可回退的代理链。
if [ -z "${GOPROXY:-}" ]; then
  export GOPROXY="https://goproxy.cn,https://proxy.golang.org,direct"
fi

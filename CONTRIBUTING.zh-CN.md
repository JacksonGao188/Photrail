# 参与贡献 Photrail

[English](CONTRIBUTING.md) | 简体中文

感谢你对 Photrail 的关注！欢迎各种形式的贡献：Bug 反馈、文档修正、界面打磨以及功能 PR。

## 开始之前

- 较大的改动请先开 Issue 讨论方案，避免重复劳动。
- 发现安全漏洞时**不要公开提 Issue**，请按 [SECURITY.md](SECURITY.md) 中的方式私下报告。
- 参与本项目即表示你同意遵守[行为准则](CODE_OF_CONDUCT.md)。

## 开发环境

前置条件：Docker Desktop、Node 22+、pnpm（可通过 corepack 启用）。若本机没有 Go，初始化脚本会自动下载官方工具链。

```bash
./scripts/bootstrap.sh   # 工具链、.env、PostgreSQL/Redis、依赖安装与构建
pnpm dev                 # API :8080 + 前端 :5173
```

架构说明、环境变量与常用命令见 [README.zh-CN.md](README.zh-CN.md)。

## 提交改动

1. Fork 仓库，并从 `main` 或 `develop` 创建分支（分支名建议有描述性，如 `fix/exif-empty`、`feat/watermark-xxx`）。
2. 保持提交聚焦，提交信息清晰；推荐使用 Conventional Commits 风格（`feat:`、`fix:`、`docs:`、`chore:` 等）。
3. 遵循现有代码风格：
   - TypeScript：严格模式，非必要不使用 `any`。
   - Go：保持 `gofmt` / `go vet` 通过。
4. 行为变更请补充或更新测试：
   - 前端：`pnpm test`（Vitest）
   - 后端：`cd apps/api && go test ./...`
5. 推送前运行检查：
   ```bash
   pnpm typecheck
   pnpm test
   pnpm build
   cd apps/api && go test ./...
   ```
6. 若改动涉及 CodeGraph 索引的代码且本地使用 CodeGraph，请执行 `codegraph index --force`（见 `CLAUDE.md`）。
7. 向 `develop` 分支（维护者可直接对 `main`）提交 PR，按模板填写说明，并用 `Closes #123` 关联相关 Issue。

## 反馈 Bug

请使用 [Bug 反馈模板](.github/ISSUE_TEMPLATE/bug_report.yml)，并尽量提供：

- 复现步骤
- 期望结果与实际结果
- 运行环境（操作系统、Node/pnpm/Go 版本、浏览器）
- 相关日志或截图

## 功能建议

请使用 [功能建议模板](.github/ISSUE_TEMPLATE/feature_request.yml)，重点描述你想解决的问题，而不仅是实现方案。

## 许可

提交贡献即表示你同意以 [MIT 许可证](LICENSE) 授权你的贡献。

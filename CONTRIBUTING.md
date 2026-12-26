# Contributing to Photrail

English | [简体中文](CONTRIBUTING.zh-CN.md)

Thanks for your interest in Photrail! Contributions of all kinds are welcome — bug reports, documentation fixes, UI polish, and feature PRs.

## Before you start

- For non-trivial changes, please open an issue first to discuss the approach so we don't duplicate work.
- For security vulnerabilities, **do not open a public issue** — follow [SECURITY.md](SECURITY.md) instead.
- By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Development setup

Prerequisites: Docker Desktop, Node 20+, pnpm (corepack). Go is downloaded automatically by the bootstrap script if missing.

```bash
./scripts/bootstrap.sh   # toolchain, .env, PostgreSQL/Redis, dependencies, build
pnpm dev                 # API :8080 + web :5173
```

See the [README](README.md) for architecture, environment variables, and common commands.

## Making changes

1. Fork the repository and create a branch from `main` or `develop` (use a descriptive name such as `fix/exif-empty` or `feat/watermark-xxx`).
2. Keep commits focused and write clear commit messages. Conventional Commits style (`feat:`, `fix:`, `docs:`, `chore:` …) is appreciated.
3. Follow the existing code style:
   - TypeScript: strict mode, no `any` unless unavoidable.
   - Go: `gofmt` / `go vet`.
4. Add or update tests when behavior changes:
   - Frontend: `pnpm test` (Vitest)
   - Backend: `cd apps/api && go test ./...`
5. Run checks before pushing:
   ```bash
   pnpm typecheck
   pnpm test
   pnpm build
   cd apps/api && go test ./...
   ```
6. If your change modifies code indexed by CodeGraph and the project uses it locally, run `codegraph index --force` (see `CLAUDE.md`).
7. Open a pull request against `develop` (or `main` for maintainers) and fill in the PR template. Link related issues with `Closes #123`.

## Reporting bugs

Use the [bug report template](.github/ISSUE_TEMPLATE/bug_report.yml) and include:

- Steps to reproduce
- Expected vs. actual behavior
- Environment (OS, Node/pnpm/Go versions, browser)
- Relevant logs or screenshots

## Requesting features

Use the [feature request template](.github/ISSUE_TEMPLATE/feature_request.yml) and describe the problem you want to solve, not only the solution.

## License

By contributing, you agree that your contributions will be licensed under the [MIT License](LICENSE).

# CLAUDE.md

## CodeGraph 代码图谱（优先使用）

索引位于 `.codegraph/codegraph.db`，覆盖 `apps/web`（TypeScript/React）与 `apps/api`（Go）。**阅读源码前优先调用 `codegraph_explore`**（Read-equivalent：源码 + 调用链 + 影响范围）。已返回的文件内容不要再重复 Read。

- 架构/定位/Bug 排查：直接问 `codegraph_explore`（CLI：`codegraph explore <query>`）
- 单符号/单文件：`codegraph_node`（CLI：`codegraph node <symbol>`），查调用方：`codegraph callers <symbol>`，查影响面：`codegraph impact <symbol>`
- 符号搜索：`codegraph_query`（CLI：`codegraph query <search>`）
- 查看索引状态：`codegraph status`
- 变更且编译通过后：执行 `codegraph index --force`，详见 [run-codegraph-index-after-changes](.claude/memory/run-codegraph-index-after-changes.md)

## 项目规则

1. **CodeGraph**：阅读源码优先用 `codegraph_explore`；变更编译通过后必须 `codegraph index --force`。详见 [run-codegraph-index-after-changes](.claude/memory/run-codegraph-index-after-changes.md)。

## 补充参考（`.claude/memory/`）

| 规则 | Memory | 内容 |
| ---- | ------ | ---- |
| 规则 1 (CodeGraph) | [run-codegraph-index-after-changes](.claude/memory/run-codegraph-index-after-changes.md) | 索引更新时机与命令速查 |

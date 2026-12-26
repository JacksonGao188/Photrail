---
name: run-codegraph-index-after-changes
description: codegraph index --force 的执行时机、背景说明与常见处理
metadata:
  type: reference
---

CodeGraph 是本项目的代码知识图谱，索引位于 `.codegraph/codegraph.db`（由 `.codegraph/.gitignore` 忽略，不入库）。索引由 `apps/web`（TypeScript/React）与 `apps/api`（Go）的符号、调用边和路由构成。

## 为什么必须手动重建

CodeGraph 的文件监听器有约 1 秒延迟，且重命名/移动文件可能无法被正确追踪。手动执行 `codegraph index --force` 确保索引与代码完全同步。

## 执行时机

在完成所有代码编辑并（至少）编译通过后执行。如果编译还未通过，先修复编译错误：

- 前端：`pnpm --filter @photrail/web typecheck` 或 `pnpm build:web`
- 后端：`pnpm build:api`
- 全部：`pnpm build`

## 常用命令

```bash
# 全量重建（代码变更后）
codegraph index --force

# 增量同步（仅少量改动，想快速刷新时）
codegraph sync

# 查看索引状态 / 待同步变更
codegraph status

# 命令行探索（等价于 MCP 的 codegraph_explore）
codegraph explore "发布动态的调用链"
codegraph node PostCard
```

## 注意事项

- 该命令重建 `.codegraph/codegraph.db`，耗时取决于项目规模，通常 3–10 秒
- 不要跳过此步骤——陈旧的索引会导致后续 `codegraph_explore` 查询返回过时信息，浪费 token 并可能产生错误判断
- 若提示索引被锁，执行 `codegraph unlock` 清除残留锁后重试

**Why:** 代码图谱是预计算的 SQLite 知识图谱，索引滞后会导致查询结果不准确。

**How to apply:** 代码变更完成且编译通过后，执行 `codegraph index --force`；日常排查优先用 `codegraph_explore` 而不是全局搜索。

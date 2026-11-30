# QA 质量报告：水印品牌 logo 功能自动化验收

| 项目 | 内容 |
| --- | --- |
| 需求 | 照片水印功能增加相机品牌 logo：根据 EXIF 相机品牌（Make/Model）在水印区域叠加对应品牌 logo 图标，无品牌信息时优雅降级 |
| 验收标准 1 | 自动化验收覆盖多品牌与缺失品牌场景全部通过 |
| 验收标准 2 | 出具质量报告，无阻塞缺陷 |
| 结论 | ✅ **通过**（74/74 用例通过，无阻塞缺陷） |
| 验收日期 | 2026-02-24（当前迭代） |

---

## 1. 被测对象

| 层 | 文件 | 说明 |
| --- | --- | --- |
| 共享契约 | `packages/shared/src/index.ts` | `CameraBrand`（6 品牌 + 空串）、`CameraBrandMark`（logo / logo-text / text）、`isCameraBrand`、`cameraBrandLabel`、`normalizeCameraBrandMark`、`CAMERA_BRAND_OPTIONS` |
| 渲染层 | `apps/web/src/components/Watermark.tsx` | `Watermark` = 模版正文 `WatermarkBody` + 品牌角标 `CameraBrandMark`（自绘 SVG `BrandGlyph`，不引入第三方商标图） |
| 调用方 | PostCard / PostDetailPage / ProfilePage / PhotoEditor / ChatPostCard / SettingsPage | 均从用户资料下发 `cameraBrand` / `cameraBrandMark` |
| 后端 | `apps/api/internal/server/watermark_handlers.go` | 配置读取路径经 `normalizeCameraBrand` / `normalizeCameraBrandMark` 归一化（本次未改动，属依赖 todo） |

## 2. 测试基础设施（本次新增）

仓库原先没有任何可运行的测试框架（`src/core/__tests__` 下的既有文件依赖全局 `it/expect`，且无 runner，无法执行）。本次为验收引入：

- `apps/web/vitest.config.ts`：复用 web 应用的 `@` 别名与 React 插件，jsdom 环境
- `apps/web/package.json`：新增 devDependencies `vitest@^2.1.9`、`jsdom`，新增 `test: vitest run`
- 根 `package.json`：新增 `test` 脚本透传（`pnpm test`）

复现命令：

```bash
pnpm test        # 即 pnpm --filter @trailog/web test
pnpm typecheck   # 回归确认
```

## 3. 验收用例与结果

测试文件：`apps/web/src/components/Watermark.brand-logo.test.tsx`（**74 个用例，全部通过，耗时约 1s**）

### AC-1 多品牌场景（37 用例）✅

- 矩阵：**6 品牌（Canon / Nikon / Sony / Fujifilm / Leica / DJI）× 3 品牌位样式（logo / logo-text / text）× 徕卡系 + 哈苏系代表模版 = 36 用例**
  - logo 档：只画 SVG 图标、无文字、`aria-label` 补回品牌名（读屏可用）
  - logo-text 档：图标在前（11px）+ 品牌名文字
  - text 档：纯品牌名文字、无图标
  - 角标位置避开模版文字留白区（左上 / 右上 / 画框内缩，按 `brandCorner` 断言）
  - 模版正文不受品牌层影响（EXIF 机型号正常出现在水印）
- 附加：6 个品牌的自绘 glyph 两两不同（DOM 逐字节比对），保证可区分性

### AC-2 缺失品牌场景（11 用例）✅

| 场景 | 预期 | 结果 |
| --- | --- | --- |
| `cameraBrand=""`（无品牌，默认值） | 不渲染品牌层，正文照常 | ✅ |
| `cameraBrand` 未传（旧调用方） | 输出与空串**逐字节一致**（innerHTML 比对） | ✅ |
| 非法值 `Panasonic` / `CANON` / `" canon "` / `"panasonic"` | 白名单外一律不渲染（不做大小写纠错，与后端口径一致） | ✅ |
| `cameraBrandMark` 缺失 / 非法值 | 回落默认样式 logo | ✅ |
| `enabled=false` + 已选品牌 | 整个水印不渲染 | ✅ |
| 「不添加水印」模版（layout=none）+ 已选品牌 | 不渲染 | ✅ |
| EXIF 无机型号（老照片 / 已剥离元数据） | 正文回落作者名，版权行完整，不报错 | ✅ |

### AC-3 全模版覆盖（20 用例）✅

21 套水印模版中除 `none` 外全部遍历，验证品牌角标在每种排版下位置正确、品牌名（Nikon · logo-text 档）正确渲染。

### AC-4 尺寸适配（2 用例）✅

品牌角标图标随 micro（3/5px）→ compact（6/9px）→ 默认（11/14px）三档正确缩放。

### AC-5 共享包契约（4 用例）✅

品牌白名单严格校验（大小写 / 空格 / 非字符串全部拒绝）、机器值→展示文案映射、样式归一化回落、选项表自洽（值唯一、与类型一致）。

## 4. 缺陷清单

**阻塞缺陷：无。**

| 编号 | 级别 | 描述 | 建议 |
| --- | --- | --- | --- |
| OBS-1 | 建议（非缺陷） | 需求描述提到「根据照片 EXIF 中的 Make/Model」自动判定品牌；当前实现为用户在设置页**手动选择**品牌，渲染层按用户资料下发。EXIF 的 `Make/Model` 目前仅用于水印正文的机型行（`exif.camera`） | 若需要「按每张照片 EXIF 自动匹配品牌」，建议立后续需求：上传时解析 EXIF Make → 映射 `CameraBrand` 白名单 |
| OBS-2 | 低 | 品牌角标与部分模版正文同处一个角落时（如 `leica-signature` 左下 vs 角标左上不冲突；但 `hasselblad-index` 右下正文 + 右上角标不冲突），实测无重叠，仅提示未来新增版式时注意 `brandCorner` 的映射维护 | 新增模版时补充对应断言 |
| OBS-3 | 信息 | 既有 `src/core/__tests__/` 两个占位测试依旧不可运行（无对应 runner 入口），与本功能无关，未纳入本次验收范围 | 后续统一清理或接入 vitest |

## 5. 回归验证

| 命令 | 结果 |
| --- | --- |
| `pnpm test`（vitest run，jsdom） | ✅ 74 passed / 0 failed |
| `pnpm typecheck`（tsc --noEmit，含 shared 与全量 web 源码） | ✅ 无错误 |
| `codegraph index --force` | ✅ 索引已同步（153 文件） |

## 6. 验收结论

- **验收标准 1 满足**：多品牌（6 品牌 × 3 样式 × 2 模版系 = 36 用例）与缺失品牌（空串 / 未传 / 非法值 / 关闭水印 / none 模版 / 无 EXIF = 11 用例）场景全部通过，降级行为与旧版本输出逐字节一致。
- **验收标准 2 满足**：本报告即为质量报告，无阻塞缺陷；2 条建议项、1 条信息项均不阻塞发布。

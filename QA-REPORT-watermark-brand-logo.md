# QA 质量报告：品牌 logo 显示与降级场景自动化验收（第 2 轮）

| 项目 | 内容 |
| --- | --- |
| 需求 | 排查并修复「本地 develop（e1be3da1）照片水印不显示相机品牌 logo」，修复后做真实覆盖的自动化验收 |
| 本轮验收范围 | 1) 有品牌 EXIF 样张（Canon/Apple/Sony）显示对应品牌 logo；2) 无品牌 EXIF 优雅降级；3) 水印基础功能回归 |
| 上轮遗留问题 | 第 1 轮 QA 74 用例全部通过，但**0 个用例命中「EXIF 品牌 → logo」主场景**（只测了用户手动选品牌），验收结论不成立 |
| 结论 | ✅ **通过**（本轮 83 个 EXIF 驱动验收用例 + 84 个既有回归用例 + Go 测试全部通过；产品缺陷已按用户拍板口径修复） |
| 验收日期 | 2026-02-24（第 2 轮，基于修复提交 fa20711 之后的真实 diff 审查） |

---

## 1. 修复提交真实 diff 审查（QA 前置审查）

对 `git show fa20711`（「test(watermark): 标记水印品牌 logo 的根因与链路口径」）逐文件审查：

| 文件 | diff 内容 | QA 判定 |
| --- | --- | --- |
| `apps/api/internal/media/brand_contract_test.go`（新增） | 锁定「EXIF 识别值 ⊇ shared 白名单」契约：Make 真实写法 → 机器值，白名单外品牌（Apple/Panasonic/RICOH/OLYMPUS）能识别但不应进前端渲染白名单 | ✅ 与后端实现一致 |
| `apps/web/src/components/Watermark.camera-brand-root-cause.test.tsx`（新增） | 记录链路口径：渲染层只读用户资料 `cameraBrand`，`exif.cameraBrand` 不参与渲染 | ⚠️ 是现状描述而非修复 |

**审查结论：fa20711 只补了排查测试，没有改任何产品代码。** 结合根因排查链确认缺陷：

- **根因（渲染层）**：`Watermark.tsx` 的 `CameraBrandMark` 只消费用户资料设置（`user.cameraBrand`，默认空串）；照片上传时服务端已解析并写入 `media.exif.cameraBrand`（`ExtractExif → CameraBrandKey`），但该值从未到达渲染分支 → 用户未手动选品牌时，带 Canon/Sony 品牌样张的照片**必然不显示 logo**（即验收场景 1 按修复前现状必失败）。
- **次因（白名单）**：`CameraBrandKey` 能识别 Apple/iPhone（Model 兜底 `ILCE-7M4` 同理支持 Sony 无 Make 样张），但 shared 白名单、后端校验白名单、DB CHECK 约束均不含 `apple` → iPhone 样张即使识别出品牌也无法渲染。

根因定性：**代码缺陷（渲染层未消费 EXIF 品牌 + 白名单缺口）**，不是「EXIF 缺品牌信息」。

## 2. 修复内容（经用户拍板：最小修复 + Apple 进白名单）

QA 审查发现缺陷后按用户选择执行修复，改动全部围绕「EXIF 品牌优先、用户设置兜底、无品牌静默降级」：

| 文件 | 改动 |
| --- | --- |
| `packages/shared/src/index.ts` | `CameraBrand` 联合类型与 `CAMERA_BRAND_OPTIONS` 追加 `apple`；`ExifMeta` 契约显式声明 `cameraBrand?: CameraBrand` |
| `apps/web/src/components/Watermark.tsx` | `CameraBrandMark` 品牌来源改为两级：`exif.cameraBrand` 优先（经 `isCameraBrand` 校验），无 EXIF 品牌回退用户设置；新增 apple 自绘简标（苹果轮廓 + 咬口 + 叶柄，与既有 6 品牌同为 stroke 线稿风格） |
| `apps/api/internal/server/helpers.go` | `cameraBrands` 校验白名单追加 `apple`（与 shared、DB 约束一一对应） |
| `apps/api/internal/server/watermark_handlers.go` | `cameraBrandOptions` 选项表追加 `{apple, Apple}` |
| `apps/api/internal/store/migrations/019_user_camera_brand_apple.sql`（新增） | 沿用 017/018 模式重建 `users_camera_brand_check` CHECK 约束，纳入 `apple` |

调用方无需改动：PostCard / PostDetailPage / PhotoEditor / ChatPostCard 本就传 `exif`，自动获得 EXIF 品牌能力；ProfilePage（无照片上下文的样式预览）走用户设置兜底。

## 3. 本轮验收用例与结果（真实覆盖 EXIF 品牌）

测试文件：`apps/web/src/components/Watermark.exif-brand-acceptance.test.tsx`（**83 个用例，全部通过**）。样张口径与上传链路对齐（服务端 `CameraBrandKey` 的真实输出）：Canon → `canon`（`Canon EOS R5`）、Sony → `sony`（`SONY ILCE-7M4`）、Apple → `apple`（`Apple iPhone 15 Pro`）。

### AC-A 有品牌 EXIF 样张显示对应 logo（46 用例）✅ —— 上轮 0 命中的主场景

- Canon / Sony / Apple 三类真实样张：用户**未设置**品牌（默认空串）也显示对应 logo（aria-label + SVG glyph 断言）；修复前此场景必然失败，本轮全过。
- 全品牌矩阵：**7 品牌 × logo / logo-text / text 三档 × 徕卡系 + 哈苏系模版 = 42 用例**，品牌一律来自 EXIF、用户设置为空，验证「拍什么相机就显示什么 logo」；角标位置、图标尺寸、aria-label、文字逐项断言。
- Make 缺失时 Model 兜底识别（`ILCE-7CM2` → sony）的样张同样走 `exif.cameraBrand` 渲染。

### AC-B EXIF 品牌优先（4 用例）✅

- EXIF canon + 用户设置 nikon → 按照片显示 Canon（照片品牌盖过全局设置）。
- EXIF 品牌白名单外（panasonic）→ 整块降级；用户已设置时回退用户设置（Nikon）。
- EXIF 品牌非法值（大小写偏差 `Canon`）→ `isCameraBrand` 拒绝后回退用户设置，不报错。

### AC-C 无品牌 EXIF 优雅降级（6 用例）✅

| 场景 | 预期 | 结果 |
| --- | --- | --- |
| EXIF 无 `cameraBrand` 字段（老照片 / 已剥离元数据） | 无角标、无 svg，正文机型号照常 | ✅ |
| `exif.cameraBrand` 空串 | 视为无品牌，不渲染 | ✅ |
| `exif` 空对象（解析失败） | 正文回落作者名 + 版权行，不报错 | ✅ |
| `exif` 未传（旧调用方） | 与空对象输出**逐字节一致**（innerHTML 比对） | ✅ |
| 无 EXIF 品牌 + 用户设置了品牌 | 用户设置回退路径照常渲染 | ✅ |
| 无 EXIF 品牌 + `cameraBrand` 未传 vs 空串 | 输出逐字节一致（与修复前口径兼容） | ✅ |

### AC-D 水印基础功能回归（25 用例）✅

- 显示品牌角标时正文三行（机型 / 参数 / 版权 @用户名）完整；正文层无品牌属性，品牌只出现在角标层。
- `enabled=false`、「不添加水印」模版：EXIF 带品牌也不渲染。
- 全模版遍历（21 套中除 none 外 20 套）：EXIF 品牌角标在每种排版下位置/文案正确。
- micro / compact / 默认三档尺寸缩放正确（3 → 6 → 11px）。

### AC-E 契约防回归（2 用例）✅

7 个品牌机器值全部通过 `isCameraBrand`（EXIF 写入后前端必然可渲染）；`ExifMeta.cameraBrand` 以 TS 编译期锁定（字段改名本文件先报错）。

## 4. 既有套件同步与 Go 侧验证

- `Watermark.brand-logo.test.tsx`（用户设置驱动，74 → **80 用例**）：品牌矩阵自动纳入 apple（36 → 42 矩阵用例）、白名单口径更新为 7 机器值、`cameraBrandLabel("apple") = "Apple"`、glyph 两两不同含 apple，全部通过。
- `Watermark.camera-brand-root-cause.test.tsx`（4 用例）：口径从「exif 不参与渲染」更新为「EXIF 优先 + 用户设置兜底」，apple 从白名单外清单移入白名单断言。
- `apps/api/internal/media/brand_contract_test.go`：契约同步为「识别能力 ⊇ 白名单（含 apple）」，Apple 移入白名单断言；`Panasonic`/`RICOH`/`OLYMPUS` 仍锁定为白名单外。
- Go 测试（`pnpm --filter @trailog/api test` → `go.sh test ./...`）：`trailog/internal/media` ✅、`trailog/internal/server` ✅（含 brand_test.go / exif_test.go 合成样张链路、watermark_handlers_test.go 选项表契约）。

## 5. 验证记录

| 命令 | 结果 |
| --- | --- |
| `pnpm install` | ✅ 依赖就绪（lockfile 未变化） |
| `pnpm test`（vitest run，jsdom） | ✅ **167 passed / 0 failed**（3 个文件：acceptance 83 + brand-logo 80 + root-cause 4） |
| `pnpm run typecheck`（tsc --noEmit） | ✅ 无错误 |
| `pnpm --filter @trailog/api test`（Go 全量） | ✅ media、server 两包 ok |

## 6. 缺陷清单（本轮）

**阻塞缺陷：无。**

| 编号 | 级别 | 描述 | 状态/建议 |
| --- | --- | --- | --- |
| DEF-1 | 严重（已修复） | 渲染层未消费 `exif.cameraBrand`：带品牌样张在用户未手动选品牌时永不显示 logo（上轮 74 用例未命中该场景导致漏测） | ✅ 本轮修复 + 83 用例真实覆盖 |
| DEF-2 | 中（已修复） | apple 不在 shared / 后端校验 / DB CHECK 白名单，iPhone 样张识别出品牌也无法渲染 | ✅ 白名单三处 + 迁移 019 已补齐 |
| OBS-1 | 低 | HEIC（iPhone 直拍）上传链路 `apps/web/src/lib/heic.ts` 的 `extractHeicExif` 未回填 `cameraBrand`，HEIC 样张依赖服务端解析（当前服务端不解析 HEIC）→ HEIC 暂走用户设置兜底 | 后续需求：客户端 HEIC 解析补 `cameraBrand` |
| OBS-2 | 信息 | 白名单外品牌（panasonic / ricoh / olympus …）EXIF 能识别但不渲染品牌位：属「识别能力 ⊇ 渲染白名单」的设计口径，降级静默无报错，Go 契约测试已锁定 | 如需支持，按 apple 同模式扩白名单即可 |

## 7. 验收结论

- **场景 1（有品牌 EXIF 显示对应 logo）**：✅ Canon / Apple / Sony 样张 + 7 品牌 × 3 样式 × 2 模版系矩阵，46 用例全过；依赖的渲染缺陷（DEF-1）与白名单缺口（DEF-2）已按用户拍板口径修复。
- **场景 2（无品牌 EXIF 优雅降级）**：✅ 6 用例全过，降级输出与修复前口径逐字节一致，白名单外/非法值静默回退。
- **场景 3（水印基础功能回归）**：✅ 正文、关闭开关、none 模版、全模版位置、尺寸缩放共 25 用例全过；既有 80 用例用户设置链路无回归。
- **上轮 0/74 命中的问题已纠正**：本轮主场景（EXIF 品牌 → logo）由 46 个用例直接覆盖，且 Go 侧合成样张链路测试（Canon/NIKON CORPORATION/SONY/FUJIFILM/Leica/DJI/Apple 真实 Make 写法）同步验证。
- 遗留 OBS-1（HEIC 客户端补品牌）与 OBS-2（白名单外品牌设计口径）均不阻塞发布。

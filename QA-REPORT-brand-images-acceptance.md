# QA 验收报告：品牌图片文件有效性自动化验收（QA-REPORT-brand-images-acceptance）

| 项目 | 内容 |
| --- | --- |
| 需求 | 修复「新增的相机品牌图片文件打开没有内容（空文件）」的自动化验收闭环 |
| 验收标准 | 全部品牌文件通过有效性断言（非空、可解码、尺寸正常），无品牌照片降级场景回归通过 |
| 结论 | ✅ 验收通过；本轮把「自动化验收」固化为可重复执行的一条命令，不再依赖 QA 轮手工跑测试 |
| 验收日期 | 2026-02-24 |
| 上游修复 | 根因报告 §3 全部四项已入库（脚本程序化 JPEG 编码器 + 写盘前后防空校验 + Go/web 断言 + 重新生成有效样张） |

---

## 1. 背景：为什么需要本轮「验收闭环」

根因报告（QA-REPORT-camera-brand-images-empty.md）已定性：8 张 brand-samples 曾因生成脚本内嵌
hex 字面量奇数长度被 `Buffer.from(…, "hex")` 静默截断（全部缺 EOI），打开「没有内容」。
其 §3「后续修复路径」的第 4 项是**自动化验收**——但此前验收分散在 Go/web 测试里，QA 轮
只执行测试、不留入库产物，验收能力无法持续回归。本轮补齐这一环。

## 2. 本轮变更（验收闭环本身）

| 文件 | 变更 |
| --- | --- |
| `scripts/qa-brand-images-acceptance.mjs` | **新增**：独立自动化验收入口（A/B/C/D 四步，见 §3） |
| `package.json` | 新增 `"qa:brand-images"` 脚本入口，`pnpm qa:brand-images` 一键验收 |

零业务代码改动：Watermark 组件、Go media、生成脚本、样张文件均未动。

## 3. 验收入口：`pnpm qa:brand-images` 四步验收

| 步骤 | 内容 | 通过口径 |
| --- | --- | --- |
| A 有效性断言 | 8 张样张逐一过「非空 / ≥256B / SOI(FFD8) 开头 / EOI(FFD9) 收尾 / marker 链可走通 / SOF 尺寸 96x64 / 熵编码数据非空」+ 解析 APP1 EXIF 断言 Make/Model/DateTimeOriginal 与生成脚本口径一致（goexif → cameraBrand 的数据源契约） | 8/8 通过，且目录数量恰为 8（无多余/缺失） |
| B 负向自检 | 对完整样张人为去掉末 2 字节 EOI（历史坏文件形态）、构造空文件，校验函数必须报错 | 两种坏文件均被拦截——证明断言真实有效，非橡皮图章 |
| C 重生成确定性 | 重跑 `node scripts/generate-brand-exif-samples.mjs`，产物与仓库版本逐字节比对 | 8/8 字节一致——脚本产物缺陷已消除的持续证明 |
| D 零残留校验 | `git status --porcelain` 只盯 brand-samples 目录与生成脚本 | 无任何改动，验收过程不触碰仓库文件 |

断言口径与三处既有实现保持同源：生成脚本 `validateJpeg()`、Go `brand_filename_test.go`
（`TestExtractExifBrandSamples` 的防空校验段）、web `Watermark.exif-brand-acceptance.test.tsx`。

## 4. 验收执行记录（全部实际运行，2026-02-24）

| 命令 | 结果 |
| --- | --- |
| `pnpm qa:brand-images` | ✅ 退出码 0：A 8/8 有效（1261–1529B、96x64、EXIF 正确）、B 拦截有效、C 8/8 字节一致、D 零残留 |
| `pnpm exec go test -C apps/api ./internal/media/ -count=1` | ✅ ok（`trailog/internal/media 0.781s`；含 `TestExtractExifBrandSamples` 逐张非空 + SOI/EOI + `image.Decode` 完整解码 + 像素基准比对 + cameraBrand 断言） |
| `pnpm --filter @trailog/web test` | ✅ **185/185 passed**（4 文件：exif-brand-acceptance 83 + brand-logo 89 + root-cause 4 + infer 9） |
| `git status --porcelain`（验收后） | ✅ 仅本轮有意入库的 2 个验收产物（脚本 + package.json 入口），样张与业务代码零改动 |

### 4.1 无品牌照片降级回归（验收标准第 2 条）

由 `Watermark.exif-brand-acceptance.test.tsx` AC-C 组覆盖，本轮 185/185 全绿：

- 无 cameraBrand 字段（老照片）→ 无角标、无 svg、正文照常、无报错；
- `exif.cameraBrand` 空串 / exif 空对象（解析失败）/ exif 未传（旧调用方）→ 与空对象渲染逐字节一致；
- 无 EXIF 品牌 + 用户设置品牌 → 回退用户设置照常渲染；
- AC-B 白名单外品牌（panasonic 脏值）→ 降级不渲染，口径一并回归。

### 4.2 逐字节现状盘点（A 步骤实际输出）

| 文件 | 字节 | 尺寸 | EXIF Make / Model | cameraBrand |
| --- | --- | --- | --- | --- |
| canon-eos-r5.jpg | 1363B | 96x64 | Canon / Canon EOS R5 | canon |
| nikon-z6ii.jpg | 1529B | 96x64 | NIKON CORPORATION / NIKON Z 6_2 | nikon |
| sony-ilce-7m4.jpg | 1370B | 96x64 | SONY / ILCE-7M4 | sony |
| apple-iphone-15-pro.jpg | 1323B | 96x64 | Apple / iPhone 15 Pro | apple |
| fujifilm-x100v.jpg | 1374B | 96x64 | FUJIFILM / X100V | fujifilm |
| leica-q3.jpg | 1393B | 96x64 | Leica / Leica Q3 | leica |
| dji-mavic-3pro.jpg | 1350B | 96x64 | DJI / Mavic 3 Pro | dji |
| no-brand.jpg | 1261B | 96x64 | （无 Make/Model，对照组） | 不写 |

对比历史坏文件（426–480B、全部缺 EOI）：全部为完整 JPEG，SOI 开头、EOI 收尾、可定位非空熵编码数据。

## 5. 结论

**全部品牌文件通过有效性断言（非空、可解码、尺寸正常），无品牌照片降级场景回归通过，验收关闭。**
防空校验已形成三层闭环：生成脚本写盘前后校验（坏文件不能落盘）→ Go/web 测试断言（坏文件不能入库）→
`pnpm qa:brand-images` 独立验收（验收能力可持续回归，历史坏文件形态被负向自检证明必被拦截）。

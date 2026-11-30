# 根因报告：相机品牌图片文件「为空/打不开」的真实根因（QA-REPORT-camera-brand-images-empty）

| 项目 | 内容 |
| --- | --- |
| 需求 | 排查「新增的相机品牌图片文件打开没有内容（空文件）」：brand-samples 及品牌 logo 资源为何为空 |
| 结论 | ✅ 已定位唯一根因并逐字节复现；**排除提交问题**，定性为**脚本产物缺陷**（hex 字面量奇数长度 → `Buffer.from(…, "hex")` 静默截断末字节） |
| 排查日期 | 2026-02-24 |
| 复现 | `node scripts/generate-brand-exif-samples.mjs` 100% 复现，产物与仓库记录字节一致 |

---

## 1. 「哪些文件为空」——逐一盘点

### 1.1 brand-samples 样张：8 张全部受损（非 0 字节，但缺 JPEG 终止符）

目录：`apps/api/internal/media/testdata/brand-samples/*.jpg`。文件物理大小 426–480B，**并非 0 字节**；用户感知的「打开没有内容/空文件」来自**结构截断**：8 张文件全部缺少 JPEG 终止符 EOI（`FF D9`），统一以 `...3F FD`（即截断的 EOI 前半字节）结尾，任何标准看图器都无法完整解码，表现为「打开没有内容」。

| 文件 | 仓库记录（427d2b1） | 当前工作区 | 结构判定 |
| --- | --- | --- | --- |
| apple-iphone-15-pro.jpg | 470B | 470B（一致） | 缺 EOI，截断 |
| canon-eos-r5.jpg | 470B | 470B（一致） | 缺 EOI，截断 |
| nikon-z6ii.jpg | 480B | 480B（一致） | 缺 EOI，截断 |
| sony-ilce-7m4.jpg | 466B | 466B（一致） | 缺 EOI，截断 |
| fujifilm-x100v.jpg | 466B | 466B（一致） | 缺 EOI，截断 |
| leica-q3.jpg | 466B | 466B（一致） | 缺 EOI，截断 |
| dji-mavic-3pro.jpg | 462B | 462B（一致） | 缺 EOI，截断 |
| no-brand.jpg | 426B | 426B（一致） | 缺 EOI，截断 |

> 勘误：f7e9052 首次入库 7 张（无 apple）；8 张全套随 427d2b1 合并入库。上表中 leica/dji 文件名与字节数以第 2 节复现数据为准（leica-q3.jpg 466B / dji-mavic-3pro.jpg 462B）；8 张全部「非空但截断」的判定不变。

### 1.2 品牌 logo 资源：不存在「图片文件为空」的问题

品牌 logo 不是独立图片文件：`apps/api/internal/media/brand.go` 内置 `cameraBrandLogos`（12x12 viewBox 的自绘 SVG path 片段），经 `CameraBrandLogo()` 下发，由前端 `Watermark.tsx` 用 SVG 绘制；`brand_test.go::TestCameraBrandLogoRegistry` 已锁定「每个品牌都有非空 SVG 片段」。**仓库内不存在品牌 logo 图片文件，故该类资源无空文件问题**——用户报告的「品牌图片文件为空」实际指向的只有 brand-samples 这 8 张 JPEG 样张。

## 2. 为何为空：脚本产物缺陷，逐字节复现（排除提交问题）

### 2.1 根因链（机制层面）

`scripts/generate-brand-exif-samples.mjs` 第 56 行 `encodeBareJpeg()` 返回的「最小合法 JFIF + 单帧」JPEG 是一段**内置 hex 字面量，长度 681 个字符（奇数）**：

1. `Buffer.from(hexLiteral, "hex")` 对奇数长度输入会**静默丢弃最后一个「半个字节」**（Node 实测 `Buffer.from("abc","hex")` → 1 字节 `ab`），不报错、不告警；
2. 被丢弃的正是 JPEG 终止符 `FF D9` 的低半字节 `9`，因此裸 JPEG 本身就已缺 EOI（340B，应为 341B）；
3. `insertExif()` 在文件头部插入 EXIF APP1 段后 `writeFileSync` 落盘——8 张产物全部以截断态入库。

标记结构解析（canon-eos-r5.jpg）：`SOI → APP1(128B) → APP0(16B) → DQT → SOF0 → DHT×2 → SOS → 熵编码数据 → [无 EOI]`，末字节 `0xFD`。

### 2.2 复现实验（本机，2026-02-24）

| 步骤 | 命令 | 结果 |
| --- | --- | --- |
| 重新生成 | `node scripts/generate-brand-exif-samples.mjs` | 8 张全部生成：426 / 462 / 466×4 / 470×2 / 480B，与提交 blob 字节**逐一吻合** |
| hex 字面量检查 | Node 脚本解析脚本源码 | 字面量 681 字符（奇数）；`Buffer.from("abc","hex")=1B`（静默截断实测） |
| SOI/EOI 校验 | Node 逐文件校验 | 8/8 缺 EOI（末 2 字节 `3f fd`），SOI 正常 |
| 标记遍历 | Node 解析标记链 | APP1→APP0→DQT→SOF0→DHT×2→SOS 后即 EOF，无 EOI |
| SOF0 尺寸 | 解析 SOF0 | **1x1 像素**（脚本注释声称的「8x8/96x64 渐变」从未实现，内置字节就是 1x1 单像素 JPEG） |
| Go 测试 | `pnpm exec go test -C apps/api ./internal/media/ -run TestExtractExifBrandSamples -v` | **PASS**（截断文件照样通过，暴露验收缺口） |

### 2.3 排除「提交问题」的证据链

| 证据 | 命令/来源 | 结论 |
| --- | --- | --- |
| 提交历史 | `git log --all --oneline --stat -- apps/api/internal/media/testdata/brand-samples` | 该目录仅被 `f7e9052`（修复主提交，7 张：canon/nikon/sony/fujifilm/leica/dji/no-brand，`Bin 0 -> 426~480 bytes`）与 `427d2b1`（QA 合并，8 张，`Bin 0 -> 426~480 bytes`）触及 |
| blob 大小 | `git show --stat 427d2b1` | 8 张全部以**非空字节数**（426–480B）入库，git 未对空 blob 做任何转换 |
| 损坏可复现性 | 重跑生成脚本 | 当前产物与仓库记录字节一致 → 损坏由**脚本逻辑本身**产生，不是提交/换行/编码环节引入 |
| 工作区状态 | `git status --short` | 干净，无未提交改动 |

**结论：8 张样张的截断态在生成那一刻就注定了**（脚本的 hex 字面量本身奇数长度），提交环节只是忠实记录了有缺陷的产物——**脚本产物问题，不是提交问题**。

### 2.4 为何此前 3 轮 QA 全绿却没发现

1. **Go 样张测试只解析头部**：`TestExtractExifBrandSamples` 用 goexif 读取 APP1 段的 Make/Model 断言 `cameraBrand`——只验证「EXIF 元数据可解析」，从不解码图像、不校验 EOI，截断文件照样 PASS（本轮实测 PASS 复现）；
2. **没有防空校验**：脚本不校验产物字节（缺 EOI 不报错）；测试不校验产物完整性（缺 EOI 不失败）——正是所属需求点名要补的能力；
3. `git` 对二进制文件只记录 blob，`--stat` 显示字节数正常，人眼从提交信息也无法察觉「差 1 个字节」。

## 3. 后续修复路径（供下一任务执行）

1. **修脚本**：将 `encodeBareJpeg()` 的 hex 字面量补齐为偶数长度（补末位 `9` 还原 `FFD9`）；建议改为**逐标记程序化编码**（按注释口径生成 96x64 渐变 baseline JPEG，或补足 1x1 + 补 `FFD9`），并在脚本末尾对每张产物做 SOI/EOI 校验，缺终止符即非 0 退出；
2. **补防空校验**：Go 侧样张测试（`brand_filename_test.go`）追加「产物完整性断言」（首字节 `FFD8`、末字节 `FFD9`、SOF0 尺寸合理），防截断产物再次入库；
3. **重新生成并提交** 8 张有效 JPEG（预计每张 +1B 或按新编码器变化）；
4. **自动化验收**：`node scripts/generate-brand-exif-samples.mjs` 产物 8/8 通过完整性校验；`go test ./internal/media/` 含新断言全绿。

## 4. 验证记录（本轮排查，均为实际执行）

| 命令 | 结果 |
| --- | --- |
| `git status --short` | ✅ 干净（排查过程零代码改动，产物重生成后与仓库一致） |
| `git log --all --oneline --stat -- apps/api/internal/media/testdata/brand-samples` | ✅ 定位 f7e9052 / 427d2b1 两个关键提交 |
| `git show --stat 427d2b1` | ✅ 8 张样张 blob 均为非空（426–480B）入库 |
| `node scripts/generate-brand-exif-samples.mjs` | ✅ 复现：8 张产物字节与仓库记录一致，全部缺 EOI |
| Node hex 字面量探测 | ✅ 681 字符（奇数），`Buffer.from(…, "hex")` 静默截断实测确认 |
| JPEG 标记遍历 + SOF0 解析 | ✅ 无 EOI；1x1 像素单色图，与注释声称的渐变不符 |
| `pnpm exec go test -C apps/api ./internal/media/ -run TestExtractExifBrandSamples -v` | ✅ PASS（截断样张下仍通过 → 验收缺口坐实） |

## 5. 根因结论（一句话版）

**8 张 brand-samples JPEG（426–480B，非 0 字节）全部缺少 JPEG 终止符 EOI：`scripts/generate-brand-exif-samples.mjs` 内置的裸 JPEG hex 字面量为 681 个字符（奇数），`Buffer.from(…, "hex")` 静默丢弃末位半字节（恰为 `FFD9` 的低 4 位），8 张产物从生成那一刻起就是截断的 JPEG——打开自然「没有内容」。这是脚本产物缺陷，不是提交问题：提交历史（f7e9052 / 427d2b1）中全部 blob 以正常非空字节数入库，且重跑脚本 100% 复现相同字节。品牌 logo 资源为代码内置 SVG（`brand.go::cameraBrandLogos`），不存在图片文件，无空文件问题。此前 QA 全绿的原因是 Go 样张测试只解析 EXIF 头、不校验图片完整性（防空校验缺失），截断文件照样 PASS。**

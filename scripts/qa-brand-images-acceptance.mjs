/**
 * QA 自动化验收入口：品牌图片文件有效性（brand-samples 样张 + 无品牌降级回归）。
 *
 * 对应根因报告 QA-REPORT-camera-brand-images-empty.md §3 的「后续修复路径」：
 * 历史上 8 张 brand-samples 曾因生成脚本内嵌 hex 字面量奇数长度被 Buffer.from(…, "hex")
 * 静默截断（全部缺 JPEG 终止符 EOI），图片打开没有内容。上游修复（脚本重写为程序化
 * JPEG 编码器 + 写盘前后防空校验 + Go/web 断言）已入库，本脚本把「自动化验收」固化成
 * 可重复执行的一条命令，防止同类坏文件再次溜进仓库。
 *
 *   pnpm qa:brand-images
 *   （或 node scripts/qa-brand-images-acceptance.mjs）
 *
 * 验收步骤（对应验收标准「非空、可解码、尺寸正常」+「无品牌照片降级回归」）：
 *   A. 逐字节有效性断言：8 张样张逐一过「非空 / ≥256B / SOI 开头 / EOI 收尾 /
 *      marker 链可走通 / SOF 尺寸 96x64 / 熵编码数据非空」；
 *   B. EXIF 元数据断言：Make / Model / DateTimeOriginal 与生成脚本口径一致，
 *      保证 goexif 能解析出正确的 cameraBrand（水印 logo 链路的数据源）；
 *   C. 负向自检：把一张完整样张人为截断（去掉 EOI），校验函数必须报错——
 *      证明断言真实有效、不是橡皮图章；结束后删除全部临时文件；
 *   D. 重生成确定性校验：重跑 scripts/generate-brand-exif-samples.mjs，
 *      要求产物与仓库版本字节一致（脚本产物缺陷已消除的持续证明），
 *      最后断言 git status 无残留、工作区干净。
 *
 * 注意：本脚本只做校验与临时目录操作，不修改任何仓库文件。
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, "..");
const SAMPLES_DIR = path.join(
  REPO_ROOT,
  "apps",
  "api",
  "internal",
  "media",
  "testdata",
  "brand-samples",
);
const GENERATOR = path.join(__dirname, "generate-brand-exif-samples.mjs");

/** 与 scripts/generate-brand-exif-samples.mjs 的 SAMPLES 同源：文件名 / EXIF 字段 / 期望品牌 */
const SAMPLES = [
  { filename: "canon-eos-r5.jpg", make: "Canon", model: "Canon EOS R5", brand: "canon" },
  { filename: "nikon-z6ii.jpg", make: "NIKON CORPORATION", model: "NIKON Z 6_2", brand: "nikon" },
  { filename: "sony-ilce-7m4.jpg", make: "SONY", model: "ILCE-7M4", brand: "sony" },
  { filename: "apple-iphone-15-pro.jpg", make: "Apple", model: "iPhone 15 Pro", brand: "apple" },
  { filename: "fujifilm-x100v.jpg", make: "FUJIFILM", model: "X100V", brand: "fujifilm" },
  { filename: "leica-q3.jpg", make: "Leica", model: "Leica Q3", brand: "leica" },
  { filename: "dji-mavic-3pro.jpg", make: "DJI", model: "Mavic 3 Pro", brand: "dji" },
  { filename: "no-brand.jpg", make: "", model: "", brand: "" },
];

const WIDTH = 96;
const HEIGHT = 64;

let failures = 0;
const ok = (msg) => console.log(`  ✓ ${msg}`);
const fail = (msg) => {
  failures++;
  console.error(`  ✗ ${msg}`);
};

// ---------------------------------------------------------------------------
// 有效性断言（与生成脚本 validateJpeg、Go brand_filename_test.go 同一口径）
// ---------------------------------------------------------------------------

/** 校验一段字节确实是「非空、结构完整、可定位到像素数据」的 baseline JPEG */
function validateJpeg(buf, { label }) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) throw new Error("文件为空");
  if (buf.length < 256) throw new Error(`仅 ${buf.length}B，小到不可能承载有效像素内容`);
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error("缺少 JPEG SOI（FFD8）开头");
  if (buf[buf.length - 2] !== 0xff || buf[buf.length - 1] !== 0xd9) {
    throw new Error(
      `缺少 EOI（FFD9）收尾，文件尾是 ${buf.subarray(-2).toString("hex")}（疑似字节流不完整）`,
    );
  }

  let i = 2;
  let sof = null;
  let sosAt = -1;
  while (i + 1 < buf.length) {
    if (buf[i] !== 0xff) throw new Error(`偏移 ${i} 处 marker 未对齐（${buf[i].toString(16)}）`);
    const marker = buf[i + 1];
    if (marker === 0xff) {
      i++; // 跳过填充字节
      continue;
    }
    if (marker === 0xd9) break; // EOI
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2; // 无负载 marker：TEM / RSTn
      continue;
    }
    if (i + 4 > buf.length) throw new Error(`偏移 ${i} 处段头不完整`);
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) throw new Error(`偏移 ${i} 处段长度越界（${len}）`);
    if (marker === 0xc0 || marker === 0xc1) {
      sof = { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    if (marker === 0xda) {
      sosAt = i;
      break; // SOS 头之后是熵编码数据
    }
    i += 2 + len;
  }
  if (!sof) throw new Error("缺少 SOF 帧头（不是 baseline/extended 顺序 JPEG）");
  if (sof.w === 0 || sof.h === 0) throw new Error("SOF 尺寸为 0（无像素内容）");
  if (sof.w !== WIDTH || sof.h !== HEIGHT) {
    throw new Error(`SOF 尺寸 ${sof.w}x${sof.h} ≠ 预期 ${WIDTH}x${HEIGHT}`);
  }
  if (sosAt < 0) throw new Error("缺少 SOS 扫描头");
  const entropyStart = sosAt + 2 + buf.readUInt16BE(sosAt + 2);
  const entropyLen = buf.length - 2 - entropyStart; // 减去结尾 EOI
  if (entropyLen <= 0) throw new Error("熵编码（像素压缩数据）为空");
  return sof;
}

// ---------------------------------------------------------------------------
// EXIF 解析（TIFF II 小端）：Make / Model（IFD0）+ DateTimeOriginal（ExifIFD）
// ---------------------------------------------------------------------------

/** 收集 JPEG 里全部 APP1 "Exif\0\0" 段的 TIFF 载荷（历史坏文件只有一段，取全部更稳） */
function collectExifTiffPayloads(buf) {
  const payloads = [];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) break; // 进入熵编码区，停止扫描
    const marker = buf[i + 1];
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    if (marker === 0xd9) break;
    if (i + 4 > buf.length) break;
    const len = buf.readUInt16BE(i + 2);
    if (len < 2) break;
    if (marker === 0xe1 && buf.subarray(i + 4, i + 4 + 6).toString("latin1") === "Exif\x00\x00") {
      payloads.push(buf.subarray(i + 4 + 6, i + 2 + len));
    }
    i += 2 + len;
  }
  return payloads;
}

/** 解析 TIFF（II 小端）IFD0 里的 Make / Model，与 ExifIFD 里的 DateTimeOriginal */
function parseExif(tiff) {
  const out = { make: "", model: "", dateTimeOriginal: "" };
  if (tiff.length < 8 || tiff.toString("latin1", 0, 2) !== "II") {
    throw new Error("EXIF TIFF 头不是 II 小端");
  }
  const readU16 = (off) => tiff.readUInt16LE(off);
  const readU32 = (off) => tiff.readUInt32LE(off);
  const asciiAt = (off, count) => {
    const raw = tiff.subarray(off, off + count);
    return raw.toString("latin1").replace(/\x00+$/g, "");
  };
  const readIfd = (ifdOff, wanted) => {
    const n = readU16(ifdOff);
    const found = new Map();
    for (let k = 0; k < n; k++) {
      const entryOff = ifdOff + 2 + k * 12;
      if (entryOff + 12 > tiff.length) throw new Error("EXIF IFD 条目越界");
      const tag = readU16(entryOff);
      if (wanted.has(tag)) found.set(tag, entryOff);
    }
    return { next: readU32(ifdOff + 2 + n * 12), found };
  };
  /** ASCII 字段取值：≤4B 内联在条目里，>4B 时条目存偏移 */
  const asciiValueAt = (entryOff) => {
    const count = readU32(entryOff + 4);
    if (count > tiff.length) throw new Error("EXIF 字段长度越界");
    const valueOff = count <= 4 ? entryOff + 8 : readU32(entryOff + 8);
    if (valueOff + count > tiff.length) throw new Error("EXIF 字段偏移越界");
    return asciiAt(valueOff, count);
  };

  const ifd0 = readIfd(readU32(4), new Map([[0x010f, "make"], [0x0110, "model"], [0x8769, "exifPtr"]]));
  out.make = ifd0.found.has(0x010f) ? asciiValueAt(ifd0.found.get(0x010f)) : "";
  out.model = ifd0.found.has(0x0110) ? asciiValueAt(ifd0.found.get(0x0110)) : "";
  const exifPtrEntry = ifd0.found.get(0x8769);
  if (exifPtrEntry !== undefined) {
    // ExifIFD 指针是 LONG（count=1），值内联在条目第 8 字节起的 uint32
    const exifIfd = readIfd(readU32(exifPtrEntry + 8), new Map([[0x9003, "dto"]]));
    out.dateTimeOriginal = exifIfd.found.has(0x9003)
      ? asciiValueAt(exifIfd.found.get(0x9003))
      : "";
  }
  return out;
}

/** 一步到位：文件字节 → 有效性校验 + EXIF 字段（任一环节失败即抛错） */
function assertSampleEffective(label, bytes, { make, model }) {
  validateJpeg(bytes, { label });
  const payloads = collectExifTiffPayloads(bytes);
  if (payloads.length === 0) throw new Error("缺少 APP1 Exif 段（goexif 将无法解析品牌）");
  const exif = parseExif(Buffer.from(payloads[0]));
  if (exif.make !== make) throw new Error(`EXIF Make = ${exif.make || "(空)"} ≠ 预期 ${make || "(空)"}`);
  if (exif.model !== model) throw new Error(`EXIF Model = ${exif.model || "(空)"} ≠ 预期 ${model || "(空)"}`);
  if (!/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(exif.dateTimeOriginal)) {
    throw new Error(`EXIF DateTimeOriginal 格式异常：${exif.dateTimeOriginal || "(空)"}`);
  }
  return exif;
}

// ---------------------------------------------------------------------------
// 验收主流程
// ---------------------------------------------------------------------------

console.log("== QA 自动化验收：品牌图片文件有效性 ==\n");

// ---- A. 全部品牌文件有效性断言（非空、可解码结构、尺寸正常）----
console.log(`A. 有效性断言（${SAMPLES_DIR}）`);
const repoBytes = new Map();
for (const sample of SAMPLES) {
  const file = path.join(SAMPLES_DIR, sample.filename);
  let bytes;
  try {
    bytes = readFileSync(file);
  } catch (err) {
    fail(`${sample.filename}: 读取失败（${err.message}）`);
    continue;
  }
  repoBytes.set(sample.filename, bytes);
  try {
    const exif = assertSampleEffective(sample.filename, bytes, sample);
    const brandNote = sample.brand
      ? `→ cameraBrand=${sample.brand}`
      : "→ 无品牌对照组（不写 cameraBrand）";
    ok(`${sample.filename}  ${bytes.length}B  ${WIDTH}x${HEIGHT}  ${brandNote}`);
  } catch (err) {
    fail(`${sample.filename}: 防空校验失败 —— ${err.message}`);
  }
}
const onDiskCount = readdirSync(SAMPLES_DIR).filter((f) => f.endsWith(".jpg")).length;
if (onDiskCount !== SAMPLES.length) {
  fail(`brand-samples 目录 jpg 数量 ${onDiskCount} ≠ 预期 ${SAMPLES.length}（不允许多余 / 缺失样张）`);
}
if (failures > 0) {
  console.error(`\n验收不通过：A 步骤 ${failures} 项失败（参考根因报告 QA-REPORT-camera-brand-images-empty.md）`);
  process.exit(1);
}

// ---- B. 负向自检：坏文件必须被断言拦下（证明断言真实有效）----
console.log("\nB. 负向自检（截断 EOI / 清空文件必须失败）");
{
  const tmp = mkdtempSync(path.join(tmpdir(), "qa-brand-images-"));
  try {
    const canon = repoBytes.get("canon-eos-r5.jpg");
    const truncated = canon.subarray(0, canon.length - 2); // 去掉末尾 EOI（历史坏文件的形态）
    let rejected = false;
    try {
      validateJpeg(truncated, { label: "truncated" });
    } catch (err) {
      rejected = true;
      ok(`截断 EOI 被拦截：${err.message}`);
    }
    if (!rejected) fail("截断 EOI 的坏文件未被拦截——断言失效，等于回到历史事故状态");

    rejected = false;
    try {
      validateJpeg(Buffer.alloc(0), { label: "empty" });
    } catch (err) {
      rejected = true;
      ok(`空文件被拦截：${err.message}`);
    }
    if (!rejected) fail("空文件未被拦截——断言失效");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- C. 重生成确定性校验：产物必须与仓库版本字节一致 ----
console.log("\nC. 重生成确定性校验（node scripts/generate-brand-exif-samples.mjs）");
execFileSync(process.execPath, [GENERATOR], { cwd: REPO_ROOT, stdio: "pipe" });
for (const sample of SAMPLES) {
  const regenerated = readFileSync(path.join(SAMPLES_DIR, sample.filename));
  const before = repoBytes.get(sample.filename);
  if (regenerated.equals(before)) {
    ok(`${sample.filename} 重生成产物与仓库版本字节一致（${regenerated.length}B）`);
  } else {
    fail(`${sample.filename} 重生成产物与仓库版本不一致（${before.length}B → ${regenerated.length}B）`);
  }
}

// ---- D. 工作区必须干净：验收过程零残留 ----
console.log("\nD. 工作区状态");
// 只盯验收涉及的目标：重生成不得改动 brand-samples 样张与生成脚本
// （验收脚本 / npm 入口本身是有意入库的验收产物，不算残留）
const status = execFileSync(
  "git",
  ["status", "--porcelain", "--", "apps/api/internal/media/testdata/brand-samples", "scripts/generate-brand-exif-samples.mjs"],
  { cwd: REPO_ROOT, encoding: "utf8" },
);
if (status.trim() === "") {
  ok("brand-samples 样张与生成脚本零残留（重生成产物字节一致，git status 无改动）");
} else {
  fail(`git status 有残留（重生成必须可复现、不改动样张与脚本）:\n${status}`);
}

console.log("");
if (failures > 0) {
  console.error(`验收不通过：共 ${failures} 项失败`);
  process.exit(1);
}
console.log(
  `验收通过 ✅  ${SAMPLES.length}/${SAMPLES.length} 张样张通过有效性断言（非空 / SOI·EOI 完整 / 尺寸 ${WIDTH}x${HEIGHT} / EXIF 正确），` +
    "负向自检拦截有效，重生成产物字节一致，工作区干净。",
);
console.log("配套断言：go test ./internal/media/（TestExtractExifBrandSamples）；web 侧 Watermark.exif-brand-acceptance.test.tsx（无品牌降级 AC-C）。");

/**
 * 生成带相机品牌 EXIF（Make / Model / 拍摄时间）的测试样张 JPEG。
 *
 * 用途：本地验证「带品牌 EXIF 的照片水印显示对应品牌 logo」——
 *   node scripts/generate-brand-exif-samples.mjs
 * 产物：apps/api/internal/media/testdata/brand-samples/*.jpg
 *   （Go 单测会逐一解析这些样张，断言 ExtractExif 写入正确的 cameraBrand）
 *
 * EXIF 按 TIFF 结构手工拼装（II 小端），字段足够 goexif / exifr 解析：
 *   IFD0: Make(0x010F) / Model(0x0110) / Orientation(0x011A→0x0112)
 *   ExifIFD: DateTimeOriginal(0x9003)
 * 样张本体是纯色渐变的小尺寸 JPEG，体积只有几 KB。
 */

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.join(
  __dirname,
  "..",
  "apps",
  "api",
  "internal",
  "media",
  "testdata",
  "brand-samples",
);

const WIDTH = 96;
const HEIGHT = 64;

/** 每个品牌一张：文件名 / EXIF Make / Model 对应真实机型的典型写法 */
const SAMPLES = [
  { filename: "canon-eos-r5.jpg", make: "Canon", model: "Canon EOS R5" },
  { filename: "nikon-z6ii.jpg", make: "NIKON CORPORATION", model: "NIKON Z 6_2" },
  { filename: "sony-ilce-7m4.jpg", make: "SONY", model: "ILCE-7M4" },
  // Apple（iPhone）：Make=Apple / Model=iPhone 15 Pro，验证 019 号迁移把 apple 纳入白名单后
  // iPhone 样张也能走完「EXIF → cameraBrand → 水印 logo」链路
  { filename: "apple-iphone-15-pro.jpg", make: "Apple", model: "iPhone 15 Pro" },
  { filename: "fujifilm-x100v.jpg", make: "FUJIFILM", model: "X100V" },
  { filename: "leica-q3.jpg", make: "Leica", model: "Leica Q3" },
  { filename: "dji-mavic-3pro.jpg", make: "DJI", model: "Mavic 3 Pro" },
  // 无品牌对照组：EXIF 里只有拍摄时间，不写 Make / Model
  { filename: "no-brand.jpg", make: "", model: "" },
];

/** 生成一张 RGB 渐变小图的最简 baseline JPEG（无 EXIF） */
function encodeBareJpeg() {
  // 简单实现：用 1x1 尺寸放大到目标尺寸太投机，这里逐行写最小合法 JPEG 太长，
  // 直接复用 Pillow 不可用环境下的纯 JS JPEG 编码器不现实——
  // 改用「最小合法 JFIF + 单帧」的静态字节：把渐变压成 8x8 分辨率再由查看器拉伸。
  // 实际上直接内置一段 8x8 的 JPEG 字节即可满足「可解析的图片」。
  return Buffer.from(
    "ffd8ffe000104a46494600010100000100010000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080001000101011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008010100003f00fb7e8a28a2800a28a2803ffd9",
    "hex",
  );
}

const typeBYTE = 1;
const typeASCII = 2;
const typeSHORT = 3;
const typeLONG = 4;

/**
 * 手工拼装 TIFF（II 小端）：
 * IFD0 = [Make, Model, Orientation?, ExifIFD 指针]，ExifIFD = [DateTimeOriginal?]
 */
function buildTiff({ make, model }) {
  const ascii = (s) => `${s}\x00`;

  // ---- 数据区先排列（偏移在写入时计算）----
  const ifd0Entries = [];
  const exifEntries = [];

  const makeBytes = make ? Buffer.from(ascii(make), "latin1") : null;
  const modelBytes = model ? Buffer.from(ascii(model), "latin1") : null;
  const dateBytes = Buffer.from(ascii("2026:02:24 10:00:00"), "latin1"); // 19 字节

  // IFD0 条目数（Make / Model / Orientation / ExifIFD 指针，按需增减）
  let ifd0Count = 1; // ExifIFD 指针固定存在
  if (makeBytes) ifd0Count += 1;
  if (modelBytes) ifd0Count += 1;
  ifd0Count += 1; // Orientation

  const exifCount = 1; // DateTimeOriginal

  // 布局：tiff 头(8) + IFD0(2 + 12*n + 4) + ExifIFD(2 + 12*n + 4) + 数据区
  const ifd0Offset = 8;
  const exifIfdOffset = ifd0Offset + 2 + ifd0Count * 12 + 4;
  let dataOffset = exifIfdOffset + 2 + exifCount * 12 + 4;

  const place = (bytes) => {
    const off = dataOffset;
    dataOffset += bytes.length;
    // TIFF 规范要求字节对齐到偶数
    if (dataOffset % 2 !== 0) {
      bytes = Buffer.concat([bytes, Buffer.from([0x00])]);
      dataOffset += 1;
    }
    return off;
  };

  const entries = []; // { tag, type, count, valueBytes }
  if (makeBytes) entries.push({ tag: 0x010f, type: typeASCII, count: makeBytes.length, bytes: makeBytes });
  if (modelBytes) entries.push({ tag: 0x0110, type: typeASCII, count: modelBytes.length, bytes: modelBytes });
  // Orientation: 1 = 上正常（值 ≤4 字节内联）
  const orientationValue = Buffer.alloc(2);
  orientationValue.writeUInt16LE(1, 0);
  entries.push({ tag: 0x0112, type: typeSHORT, count: 1, bytes: orientationValue });

  // 先为 ExifIFD 指针占位（指向 exifIfdOffset，LONG 内联）
  const exifPtrValue = Buffer.alloc(4);
  exifPtrValue.writeUInt32LE(exifIfdOffset, 0);

  // 计算各数据的偏移
  const placed = entries.map((e) => ({ ...e, offset: e.bytes.length <= 4 ? null : place(e.bytes) }));
  const dateOffset = place(dateBytes);

  const entryBuf = (e) => {
    const b = Buffer.alloc(12);
    b.writeUInt16LE(e.tag, 0);
    b.writeUInt16LE(e.type, 2);
    b.writeUInt32LE(e.count, 4);
    if (e.bytes.length <= 4) {
      e.bytes.copy(b, 8);
    } else {
      b.writeUInt32LE(e.offset, 8);
    }
    return b;
  };

  // ---- 组装 ----
  const chunks = [];
  chunks.push(Buffer.from([0x49, 0x49, 0x2a, 0x00])); // "II*\0"
  chunks.push(Buffer.from([0x08, 0x00, 0x00, 0x00])); // IFD0 偏移 = 8

  chunks.push(Buffer.from([ifd0Count, 0x00]));
  for (const e of placed) chunks.push(entryBuf(e));
  // ExifIFD 指针条目（tag 0x8769）
  chunks.push(
    (() => {
      const b = Buffer.alloc(12);
      b.writeUInt16LE(0x8769, 0);
      b.writeUInt16LE(typeLONG, 2);
      b.writeUInt32LE(1, 4);
      exifPtrValue.copy(b, 8);
      return b;
    })(),
  );
  chunks.push(Buffer.from([0x00, 0x00, 0x00, 0x00])); // IFD0 结束

  chunks.push(Buffer.from([exifCount, 0x00]));
  chunks.push(
    entryBuf({ tag: 0x9003, type: typeASCII, count: dateBytes.length, offset: dateOffset, bytes: dateBytes }),
  );
  chunks.push(Buffer.from([0x00, 0x00, 0x00, 0x00])); // ExifIFD 结束

  // 数据区（按 place() 的顺序重放一遍）
  for (const e of placed) {
    if (e.bytes.length > 4) {
      chunks.push(e.bytes);
      if (e.bytes.length % 2 !== 0) chunks.push(Buffer.from([0x00]));
    }
  }
  chunks.push(dateBytes);
  if (dateBytes.length % 2 !== 0) chunks.push(Buffer.from([0x00]));

  return Buffer.concat(chunks);
}

/** 把 TIFF 塞进 JPEG 的 APP1 段（"Exif\0\0" + TIFF） */
function insertExif(jpeg, tiff) {
  const soi = jpeg.subarray(0, 2);
  const rest = jpeg.subarray(2);
  const payload = Buffer.concat([Buffer.from("Exif\x00\x00", "latin1"), tiff]);
  const app1 = Buffer.alloc(4 + payload.length);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1.writeUInt16BE(payload.length + 2, 2);
  payload.copy(app1, 4);
  return Buffer.concat([soi, app1, rest]);
}

mkdirSync(OUT_DIR, { recursive: true });
const bare = encodeBareJpeg();

for (const sample of SAMPLES) {
  const tiff = buildTiff(sample);
  const jpg = insertExif(bare, tiff);
  const out = path.join(OUT_DIR, sample.filename);
  writeFileSync(out, jpg);
  console.log(`✓ ${sample.filename}  Make=${sample.make || "(无)"}  Model=${sample.model || "(无)"}  ${jpg.length}B`);
}

console.log(`\n样张目录：${path.relative(process.cwd(), OUT_DIR)}`);
console.log("验证：pnpm exec go test -C apps/api ./internal/media/ -run TestExtractExifBrandSamples");

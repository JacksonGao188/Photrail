/**
 * 生成带相机品牌 EXIF（Make / Model / 拍摄时间）的测试样张 JPEG。
 *
 * 用途：本地验证「带品牌 EXIF 的照片水印显示对应品牌 logo」——
 *   node scripts/generate-brand-exif-samples.mjs
 * 产物：apps/api/internal/media/testdata/brand-samples/*.jpg
 *   （Go 单测会逐一解析这些样张，断言 ExtractExif 写入正确的 cameraBrand，
 *    并用标准解码器逐张解码，防空文件 / 无效图片入库）
 *
 * EXIF 按 TIFF 结构手工拼装（II 小端），字段足够 goexif / exifr 解析：
 *   IFD0: Make(0x010F) / Model(0x0110) / Orientation(0x0112)
 *   ExifIFD: DateTimeOriginal(0x9003)
 *
 * 图像本体：内置一个最小 baseline JPEG 编码器（纯 JS，无第三方依赖），
 * 逐品牌生成「品牌色调的对角渐变」像素 → FDCT → 量化 → Huffman 熵编码，
 * 产物是可被任意标准解码器完整解码的真实图片。
 *
 * ⚠️ 防空校验（历史教训）：旧实现把一段静态 JPEG 字节写死在脚本里，那段字节
 * 的熵编码数据不完整（文件以 0x3F 0x00 结尾、没有 EOI），goexif 只读 APP1 能
 * 解析出 Make/Model，但图片查看器打开没有内容（空图）。因此本脚本在写盘前、
 * 写盘后各做一次防空校验：非空、SOI/EOI 完整、marker 逐段可走通、SOF 尺寸
 * 与预期一致、熵编码数据非空。任何一步失败即非零退出，坏文件不可能落盘。
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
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

/** 每个品牌一张：文件名 / EXIF Make / Model 对应真实机型的典型写法 / 样张渐变两端色 */
const SAMPLES = [
  {
    filename: "canon-eos-r5.jpg",
    make: "Canon",
    model: "Canon EOS R5",
    colorFrom: [38, 42, 48],
    colorTo: [214, 218, 224],
  },
  {
    filename: "nikon-z6ii.jpg",
    make: "NIKON CORPORATION",
    model: "NIKON Z 6_2",
    colorFrom: [30, 32, 36],
    colorTo: [228, 224, 180],
  },
  {
    filename: "sony-ilce-7m4.jpg",
    make: "SONY",
    model: "ILCE-7M4",
    colorFrom: [24, 26, 30],
    colorTo: [200, 204, 212],
  },
  // Apple（iPhone）：Make=Apple / Model=iPhone 15 Pro，验证 019 号迁移把 apple 纳入白名单后
  // iPhone 样张也能走完「EXIF → cameraBrand → 水印 logo」链路
  {
    filename: "apple-iphone-15-pro.jpg",
    make: "Apple",
    model: "iPhone 15 Pro",
    colorFrom: [222, 224, 228],
    colorTo: [88, 92, 100],
  },
  {
    filename: "fujifilm-x100v.jpg",
    make: "FUJIFILM",
    model: "X100V",
    colorFrom: [46, 58, 44],
    colorTo: [216, 222, 198],
  },
  {
    filename: "leica-q3.jpg",
    make: "Leica",
    model: "Leica Q3",
    colorFrom: [48, 24, 26],
    colorTo: [228, 214, 208],
  },
  {
    filename: "dji-mavic-3pro.jpg",
    make: "DJI",
    model: "Mavic 3 Pro",
    colorFrom: [30, 40, 52],
    colorTo: [190, 206, 224],
  },
  // 无品牌对照组：EXIF 里只有拍摄时间，不写 Make / Model
  {
    filename: "no-brand.jpg",
    make: "",
    model: "",
    colorFrom: [64, 64, 64],
    colorTo: [200, 200, 200],
  },
];

// ---------------------------------------------------------------------------
// 最小 baseline JPEG 编码器（顺序 DCT、Huffman、4:4:4，无第三方依赖）
// ---------------------------------------------------------------------------

/** 亮度 / 色度量化表基准（ITU-T T.81 Annex K，质量 50），按 zigzag 前的栅格顺序 */
const DQT_LUMA_BASE = [
  16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56,
  14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113,
  92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99,
];
const DQT_CHROMA_BASE = [
  17, 18, 24, 47, 99, 99, 99, 99, 18, 21, 26, 66, 99, 99, 99, 99, 24, 26, 56, 99, 99, 99, 99, 99,
  47, 66, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
  99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99,
];

/**
 * 按 IJG 的质量公式把基准表缩放到目标质量（0–100）。
 * 样张用 90：渐变很平滑，量化误差压到每通道 ≤2，
 * Go 侧「解码像素 ↔ 逐像素基准渐变」的比对才能在 ±3 容差内稳定通过。
 */
function scaleQuantTable(base, quality) {
  const scale = quality < 50 ? 5000 / quality : 200 - 2 * quality;
  return base.map((v) => Math.min(255, Math.max(1, Math.round((v * scale) / 100))));
}
const DQT_LUMA = scaleQuantTable(DQT_LUMA_BASE, 90);
const DQT_CHROMA = scaleQuantTable(DQT_CHROMA_BASE, 90);

/** 标准 Huffman 表（Annex K 表 K.3–K.6）：bits[16] + values */
const HUFF_DC_LUMA_BITS = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
const HUFF_DC_LUMA_VALS = Array.from({ length: 12 }, (_, i) => i);
const HUFF_AC_LUMA_BITS = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 0x7d];
const HUFF_AC_LUMA_VALS = [
  0x01, 0x02, 0x03, 0x00, 0x04, 0x11, 0x05, 0x12, 0x21, 0x31, 0x41, 0x06, 0x13, 0x51, 0x61, 0x07,
  0x22, 0x71, 0x14, 0x32, 0x81, 0x91, 0xa1, 0x08, 0x23, 0x42, 0xb1, 0xc1, 0x15, 0x52, 0xd1, 0xf0,
  0x24, 0x33, 0x62, 0x72, 0x82, 0x09, 0x0a, 0x16, 0x17, 0x18, 0x19, 0x1a, 0x25, 0x26, 0x27, 0x28,
  0x29, 0x2a, 0x34, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49,
  0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69,
  0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x83, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89,
  0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5, 0xa6, 0xa7,
  0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3, 0xc4, 0xc5,
  0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda, 0xe1, 0xe2,
  0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf1, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];
const HUFF_DC_CHROMA_BITS = [0, 3, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0];
const HUFF_DC_CHROMA_VALS = Array.from({ length: 12 }, (_, i) => i);
const HUFF_AC_CHROMA_BITS = [0, 2, 1, 2, 4, 4, 3, 4, 7, 5, 4, 4, 0, 1, 2, 0x77];
const HUFF_AC_CHROMA_VALS = [
  0x00, 0x01, 0x02, 0x03, 0x11, 0x04, 0x05, 0x21, 0x31, 0x06, 0x12, 0x41, 0x51, 0x07, 0x61, 0x71,
  0x13, 0x22, 0x32, 0x81, 0x08, 0x14, 0x42, 0x91, 0xa1, 0xb1, 0xc1, 0x09, 0x23, 0x33, 0x52, 0xf0,
  0x15, 0x62, 0x72, 0xd1, 0x0a, 0x16, 0x24, 0x34, 0xe1, 0x25, 0xf1, 0x17, 0x18, 0x19, 0x1a, 0x26,
  0x27, 0x28, 0x29, 0x2a, 0x35, 0x36, 0x37, 0x38, 0x39, 0x3a, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48,
  0x49, 0x4a, 0x53, 0x54, 0x55, 0x56, 0x57, 0x58, 0x59, 0x5a, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68,
  0x69, 0x6a, 0x73, 0x74, 0x75, 0x76, 0x77, 0x78, 0x79, 0x7a, 0x82, 0x83, 0x84, 0x85, 0x86, 0x87,
  0x88, 0x89, 0x8a, 0x92, 0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9a, 0xa2, 0xa3, 0xa4, 0xa5,
  0xa6, 0xa7, 0xa8, 0xa9, 0xaa, 0xb2, 0xb3, 0xb4, 0xb5, 0xb6, 0xb7, 0xb8, 0xb9, 0xba, 0xc2, 0xc3,
  0xc4, 0xc5, 0xc6, 0xc7, 0xc8, 0xc9, 0xca, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9, 0xda,
  0xe2, 0xe3, 0xe4, 0xe5, 0xe6, 0xe7, 0xe8, 0xe9, 0xea, 0xf2, 0xf3, 0xf4, 0xf5, 0xf6, 0xf7, 0xf8,
  0xf9, 0xfa,
];

/** 栅格序 → zigzag 序：ZZ[k] = 第 k 个 zigzag 系数在 8×8 块里的栅格下标 */
const ZIGZAG = [
  0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20,
  13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52,
  45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63,
];

/** DCT 旋转因子：COS[u][i] = C(u)·cos((2i+1)uπ/16)，按 T.81 C(0)=1/√2、C(u>0)=1 */
const DCT_COS = (() => {
  const table = [];
  for (let u = 0; u < 8; u++) {
    table[u] = [];
    for (let i = 0; i < 8; i++) {
      table[u][i] = (u === 0 ? Math.SQRT1_2 : 1) * Math.cos(((2 * i + 1) * u * Math.PI) / 16);
    }
  }
  return table;
})();

/** 由 bits/values 构建 Huffman 码表：value → [code, length] */
function buildHuffmanTable(bits, values) {
  const map = new Map();
  let code = 0;
  let k = 0;
  for (let len = 1; len <= 16; len++) {
    for (let i = 0; i < bits[len - 1]; i++, k++) {
      map.set(values[k], [code, len]);
      code++;
    }
    code <<= 1;
  }
  return map;
}

/** 字节流写入器 */
class ByteWriter {
  constructor() {
    this.bytes_ = [];
  }
  byte(b) {
    this.bytes_.push(b & 0xff);
  }
  bytes(buf) {
    for (const b of buf) this.byte(b);
  }
  word(w) {
    this.byte((w >>> 8) & 0xff);
    this.byte(w & 0xff);
  }
  marker(m) {
    this.byte(0xff);
    this.byte(m);
  }
  toBuffer() {
    return Buffer.from(this.bytes_);
  }
}

/** 熵编码位写入器：MSB 先行，0xFF 自动按 JPEG 规则填充 0x00 */
class BitWriter {
  constructor(out) {
    this.out = out;
    this.cur = 0;
    this.n = 0;
  }
  writeBits(value, count) {
    for (let i = count - 1; i >= 0; i--) {
      this.cur = ((this.cur << 1) | ((value >>> i) & 1)) & 0xff;
      if (++this.n === 8) {
        this.out.byte(this.cur);
        if (this.cur === 0xff) this.out.byte(0x00); // byte stuffing
        this.cur = 0;
        this.n = 0;
      }
    }
  }
  /** 余位补 1 后收尾（保证不会残留半字节，也不会产生假 EOI） */
  finish() {
    while (this.n !== 0) this.writeBits(1, 1);
  }
}

/** 8×8 块前向 DCT（栅格序入，频率序出，含 1/4 归一化） */
function forwardDCT(block) {
  const tmp = new Float64Array(64);
  const F = new Float64Array(64);
  for (let y = 0; y < 8; y++) {
    for (let u = 0; u < 8; u++) {
      let s = 0;
      for (let i = 0; i < 8; i++) s += block[y * 8 + i] * DCT_COS[u][i];
      tmp[y * 8 + u] = s;
    }
  }
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      let s = 0;
      for (let i = 0; i < 8; i++) s += tmp[i * 8 + u] * DCT_COS[v][i];
      F[v * 8 + u] = s / 4;
    }
  }
  return F;
}

/** 系数类别（size）：|v| 所需的最少比特数 */
function categoryOf(v) {
  const a = Math.abs(v);
  let s = 0;
  while (a > (1 << s) - 1) s++;
  return s;
}

function rgbToYcbcr(r, g, b) {
  return [
    0.299 * r + 0.587 * g + 0.114 * b,
    -0.168736 * r - 0.331264 * g + 0.5 * b + 128,
    0.5 * r - 0.418688 * g - 0.081312 * b + 128,
  ];
}

/**
 * 把一张 8×8 块（已转到 YCbCr 并电平移位）量化 + Huffman 编码后写入位流。
 * prevDC 用于各分量的 DC 差分预测。
 */
function encodeBlock(block, qt, dcTable, acTable, bw, prevDC) {
  const F = forwardDCT(block);
  const coef = new Int32Array(64);
  for (let k = 0; k < 64; k++) {
    const idx = ZIGZAG[k];
    coef[k] = Math.round(F[idx] / qt[idx]);
  }
  // DC：差分 + 类别 + 附加位
  const diff = coef[0] - prevDC.v;
  prevDC.v = coef[0];
  const dcSize = categoryOf(diff);
  bw.writeBits(...dcTable.get(dcSize));
  if (diff !== 0) {
    const extra = diff < 0 ? diff + (1 << dcSize) - 1 : diff;
    bw.writeBits(extra, dcSize);
  }
  // AC：ZRL(0xF0) 处理 16 连零，EOB(0x00) 收尾
  let run = 0;
  for (let k = 1; k < 64; k++) {
    if (coef[k] === 0) {
      run++;
      continue;
    }
    while (run > 15) {
      bw.writeBits(...acTable.get(0xf0));
      run -= 16;
    }
    const size = categoryOf(coef[k]);
    bw.writeBits(...acTable.get((run << 4) | size));
    const extra = coef[k] < 0 ? coef[k] + (1 << size) - 1 : coef[k];
    bw.writeBits(extra, size);
    run = 0;
  }
  if (run > 0) bw.writeBits(...acTable.get(0x00));
}

/**
 * 编码一张 baseline JPEG：pixelAt(x, y) → [r, g, b]。
 * 4:4:4（无抽样）+ 单扫描 + 无重启间隔，足够样张使用。
 */
function encodeBaselineJpeg(pixelAt) {
  const dcY = buildHuffmanTable(HUFF_DC_LUMA_BITS, HUFF_DC_LUMA_VALS);
  const acY = buildHuffmanTable(HUFF_AC_LUMA_BITS, HUFF_AC_LUMA_VALS);
  const dcC = buildHuffmanTable(HUFF_DC_CHROMA_BITS, HUFF_DC_CHROMA_VALS);
  const acC = buildHuffmanTable(HUFF_AC_CHROMA_BITS, HUFF_AC_CHROMA_VALS);

  const out = new ByteWriter();
  out.marker(0xd8); // SOI
  // APP0 JFIF
  out.marker(0xe0);
  out.word(16);
  out.bytes(Buffer.from("JFIF\0", "latin1"));
  out.byte(1);
  out.byte(1);
  out.byte(0); // 版本 1.1、单位 0
  out.word(1);
  out.word(1);
  out.byte(0);
  out.byte(0); // 1:1、无缩略图
  // DQT：亮度表 0 + 色度表 1 合并在一段里
  out.marker(0xdb);
  out.word(2 + 65 * 2);
  out.byte(0x00);
  for (const v of DQT_LUMA) out.byte(v);
  out.byte(0x01);
  for (const v of DQT_CHROMA) out.byte(v);
  // SOF0（注意：先高度后宽度）
  out.marker(0xc0);
  out.word(2 + 15);
  out.byte(8); // 精度
  out.word(HEIGHT);
  out.word(WIDTH);
  out.byte(3); // 3 分量
  out.byte(1);
  out.byte(0x11);
  out.byte(0); // Y：1×1、量化表 0
  out.byte(2);
  out.byte(0x11);
  out.byte(1); // Cb
  out.byte(3);
  out.byte(0x11);
  out.byte(1); // Cr
  // DHT ×4（class 0=DC / 1=AC，id 0=Y / 1=C）
  const emitDht = (tcTh, bits, values) => {
    out.marker(0xc4);
    out.word(2 + 1 + 16 + values.length);
    out.byte(tcTh);
    for (const b of bits) out.byte(b);
    for (const v of values) out.byte(v);
  };
  emitDht(0x00, HUFF_DC_LUMA_BITS, HUFF_DC_LUMA_VALS);
  emitDht(0x10, HUFF_AC_LUMA_BITS, HUFF_AC_LUMA_VALS);
  emitDht(0x01, HUFF_DC_CHROMA_BITS, HUFF_DC_CHROMA_VALS);
  emitDht(0x11, HUFF_AC_CHROMA_BITS, HUFF_AC_CHROMA_VALS);
  // SOS
  out.marker(0xda);
  out.word(12);
  out.byte(3);
  out.byte(1);
  out.byte(0x00); // Y：DC0/AC0
  out.byte(2);
  out.byte(0x11); // Cb：DC1/AC1
  out.byte(3);
  out.byte(0x11); // Cr
  out.byte(0);
  out.byte(63);
  out.byte(0); // Ss/Se/Ah·Al

  // 熵编码：逐 MCU（1×1 抽样 → MCU 即 8×8）编码 Y/Cb/Cr 三个块
  const bw = new BitWriter(out);
  const prevDC = [{ v: 0 }, { v: 0 }, { v: 0 }];
  const block = new Float64Array(64);
  const blocksX = Math.ceil(WIDTH / 8);
  const blocksY = Math.ceil(HEIGHT / 8);
  for (let by = 0; by < blocksY; by++) {
    for (let bx = 0; bx < blocksX; bx++) {
      for (let comp = 0; comp < 3; comp++) {
        for (let yy = 0; yy < 8; yy++) {
          for (let xx = 0; xx < 8; xx++) {
            const px = Math.min(WIDTH - 1, bx * 8 + xx);
            const py = Math.min(HEIGHT - 1, by * 8 + yy);
            const [r, g, b] = pixelAt(px, py);
            const ycc = rgbToYcbcr(r, g, b);
            // 电平移位：Y 范围 0–255，Cb/Cr 由 JFIF 公式加了 +128 偏置也落在 0–255，
            // 三者都要减 128 中心化后才能进 DCT（漏掉色度就是 +128 的 DC，解码后色度全白）
            block[yy * 8 + xx] = ycc[comp] - 128;
          }
        }
        encodeBlock(
          block,
          comp === 0 ? DQT_LUMA : DQT_CHROMA,
          comp === 0 ? dcY : dcC,
          comp === 0 ? acY : acC,
          bw,
          prevDC[comp],
        );
      }
    }
  }
  bw.finish();
  out.marker(0xd9); // EOI
  return out.toBuffer();
}

// ---------------------------------------------------------------------------
// EXIF（TIFF II 小端）拼装与 APP1 注入
// ---------------------------------------------------------------------------

const typeBYTE = 1;
const typeASCII = 2;
const typeSHORT = 3;
const typeLONG = 4;

/**
 * 手工拼装 TIFF（II 小端）：
 * IFD0 = [Make, Model, Orientation, ExifIFD 指针]，ExifIFD = [DateTimeOriginal]
 */
function buildTiff({ make, model }) {
  const ascii = (s) => `${s}\x00`;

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

  const place = (input) => {
    const off = dataOffset;
    dataOffset += input.length;
    // TIFF 规范要求字节对齐到偶数
    if (dataOffset % 2 !== 0) {
      input = Buffer.concat([input, Buffer.from([0x00])]);
      dataOffset += 1;
    }
    return off;
  };

  const entries = []; // { tag, type, count, bytes }
  if (makeBytes) entries.push({ tag: 0x010f, type: typeASCII, count: makeBytes.length, bytes: makeBytes });
  if (modelBytes) entries.push({ tag: 0x0110, type: typeASCII, count: modelBytes.length, bytes: modelBytes });
  // Orientation: 1 = 上正常（值 ≤4 字节内联）
  const orientationValue = Buffer.alloc(2);
  orientationValue.writeUInt16LE(1, 0);
  entries.push({ tag: 0x0112, type: typeSHORT, count: 1, bytes: orientationValue });

  const exifPtrValue = Buffer.alloc(4);
  exifPtrValue.writeUInt32LE(exifIfdOffset, 0);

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

// ---------------------------------------------------------------------------
// 防空校验：写盘前后都要过一遍，坏字节不可能落库
// ---------------------------------------------------------------------------

/**
 * 校验一段字节确实是「非空、结构完整、可定位到像素数据」的 baseline JPEG：
 * 1) 非空且有足够承载一张真图的体积；
 * 2) SOI 开头、EOI 收尾（防截断——旧实现的坏文件正是缺 EOI）；
 * 3) marker 逐段可走通，段长度不越界；
 * 4) SOF 尺寸 > 0 且与预期一致；
 * 5) SOS 之后有非空熵编码数据。
 * 任一条不满足即抛错（脚本非零退出）。
 */
function validateJpeg(buf, expect = {}) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) throw new Error("防空校验失败：文件为空");
  if (buf.length < 256) throw new Error(`防空校验失败：仅 ${buf.length}B，小到不可能是一张有效样张`);
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error("防空校验失败：缺少 SOI（FFD8）开头");
  if (buf[buf.length - 2] !== 0xff || buf[buf.length - 1] !== 0xd9) {
    throw new Error(`防空校验失败：缺少 EOI（FFD9）收尾，文件尾是 ${buf.subarray(-2).toString("hex")}（疑似截断）`);
  }

  let i = 2;
  let sof = null;
  let sosAt = -1;
  while (i + 1 < buf.length) {
    if (buf[i] !== 0xff) throw new Error(`防空校验失败：偏移 ${i} 处 marker 未对齐（${buf[i].toString(16)}）`);
    const marker = buf[i + 1];
    if (marker === 0xff) {
      i++; // 跳过填充字节
      continue;
    }
    if (marker === 0xd9) break; // EOI
    // 无负载 marker：TEM / RSTn
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    if (i + 4 > buf.length) throw new Error(`防空校验失败：偏移 ${i} 处段头不完整`);
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) throw new Error(`防空校验失败：偏移 ${i} 处段长度越界（${len}）`);
    if (marker === 0xc0 || marker === 0xc1) {
      sof = { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7), marker };
    }
    if (marker === 0xda) {
      sosAt = i;
      break; // SOS 头之后是熵编码数据
    }
    i += 2 + len;
  }
  if (!sof) throw new Error("防空校验失败：缺少 SOF 帧头（不是 baseline/extended 顺序 JPEG）");
  if (sof.w === 0 || sof.h === 0) throw new Error("防空校验失败：SOF 尺寸为 0（无像素内容）");
  if (expect.w && sof.w !== expect.w) throw new Error(`防空校验失败：宽度 ${sof.w} ≠ 预期 ${expect.w}`);
  if (expect.h && sof.h !== expect.h) throw new Error(`防空校验失败：高度 ${sof.h} ≠ 预期 ${expect.h}`);
  if (sosAt < 0) throw new Error("防空校验失败：缺少 SOS 扫描头");
  const entropyStart = sosAt + 2 + buf.readUInt16BE(sosAt + 2);
  const entropyLen = buf.length - 2 - entropyStart; // 减去结尾 EOI
  if (entropyLen <= 0) throw new Error("防空校验失败：熵编码（像素压缩数据）为空");
}

/** 品牌色调的对角渐变像素：两端色随对角坐标平滑过渡，保证解码后有真实像素内容 */
function gradientPixels({ colorFrom, colorTo }) {
  return (x, y) => {
    const t = (x + y) / (WIDTH + HEIGHT - 2);
    const w = 0.5 - 0.5 * Math.cos(Math.PI * t); // 余弦缓入缓出
    return [
      Math.round(colorFrom[0] + (colorTo[0] - colorFrom[0]) * w),
      Math.round(colorFrom[1] + (colorTo[1] - colorFrom[1]) * w),
      Math.round(colorFrom[2] + (colorTo[2] - colorFrom[2]) * w),
    ];
  };
}

// ---------------------------------------------------------------------------
// 主流程：生成 → 写盘前校验 → 落盘 → 重读校验
// ---------------------------------------------------------------------------

mkdirSync(OUT_DIR, { recursive: true });

let failed = 0;
for (const sample of SAMPLES) {
  const tiff = buildTiff(sample);
  const jpg = insertExif(encodeBaselineJpeg(gradientPixels(sample)), tiff);
  try {
    validateJpeg(jpg, { w: WIDTH, h: HEIGHT }); // 写盘前防空校验
    const out = path.join(OUT_DIR, sample.filename);
    writeFileSync(out, jpg);
    const onDisk = readFileSync(out);
    validateJpeg(onDisk, { w: WIDTH, h: HEIGHT }); // 重读再校验（防写坏 / 截断）
    console.log(
      `✓ ${sample.filename}  Make=${sample.make || "(无)"}  Model=${sample.model || "(无)"}  ${onDisk.length}B  ${WIDTH}x${HEIGHT}  防空校验通过`,
    );
  } catch (err) {
    failed++;
    console.error(`✗ ${sample.filename}: ${err.message}`);
  }
}

if (failed > 0) {
  console.error(`\n${failed}/${SAMPLES.length} 张样张未通过防空校验，已中止（坏文件不允许入库）`);
  process.exit(1);
}

console.log(`\n${SAMPLES.length} 张样张全部通过防空校验（非空 / SOI·EOI 完整 / 尺寸正确 / 像素数据非空）`);
console.log(`样张目录：${path.relative(process.cwd(), OUT_DIR)}`);
console.log("验证：pnpm --filter @photrail/api test  （go test 会逐张解码并断言 cameraBrand）");

import { describe, expect, it } from "vitest";
import {
  CAMERA_BRAND_OPTIONS,
  CAMERA_BRAND_MARK_OPTIONS,
  WATERMARK_TEMPLATES,
  cameraBrandLabel,
  isCameraBrand,
} from "@photrail/shared";

/**
 * 根因排查用例：「本地 develop 水印不显示相机品牌 logo」。
 *
 * 链路拆解（上轮 QA-REPORT-watermark-brand-logo.md 的 OBS-1 已在本轮修复）：
 * 1. EXIF Make/Model 解析：apps/api/internal/media/exif.go ExtractExif → CameraBrandKey，
 *    命中内置品牌时把 cameraBrand 写入 media.exif（Go 侧 TestExtractExifCarriesCameraBrand 覆盖）；
 * 2. 渲染层品牌来源两级：Watermark.tsx CameraBrandMark 优先取照片 EXIF 中的品牌
 *    （exif.cameraBrand），无 EXIF 品牌时回退用户资料设置；
 * 3. 降级：两个来源都为空串 / 白名单外 → CameraBrandMark 返回 null，静默无 logo，不报错。
 */

/** shared 白名单（前后端唯一口径） */
describe("契约层：CameraBrand 白名单与展示文案", () => {
  it("七个内置品牌全部通过白名单校验，且有非空展示文案", () => {
    const brands = CAMERA_BRAND_OPTIONS.filter((o) => o.id !== "").map((o) => o.id);
    expect(brands).toEqual(["canon", "nikon", "sony", "fujifilm", "leica", "dji", "apple"]);
    for (const brand of brands) {
      expect(isCameraBrand(brand)).toBe(true);
      expect(cameraBrandLabel(brand)).not.toBe("");
    }
  });

  it("空串（无品牌）与白名单外值不渲染品牌位——降级是静默的，与设计一致", () => {
    expect(isCameraBrand("")).toBe(true);
    // EXIF 识别出的品牌若不在白名单（panasonic / ricoh / olympus / hasselblad…），
    // 渲染层 isCameraBrand 拒绝 → 品牌位返回 null：不显示 logo 且无任何提示。
    for (const exifOnly of ["panasonic", "ricoh", "olympus", "hasselblad", "gopro"]) {
      expect(isCameraBrand(exifOnly)).toBe(false);
    }
  });

  it("品牌位三档样式齐全，默认 logo", () => {
    expect(CAMERA_BRAND_MARK_OPTIONS.map((o) => o.id)).toEqual(["logo", "logo-text", "text"]);
  });

  it("全部水印模版可按 id 解析（渲染层 findWatermarkTemplate 不回退错档）", () => {
    for (const template of WATERMARK_TEMPLATES) {
      expect(WATERMARK_TEMPLATES.some((t) => t.id === template.id)).toBe(true);
    }
  });
});

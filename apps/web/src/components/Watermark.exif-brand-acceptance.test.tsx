import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CAMERA_BRAND_OPTIONS,
  WATERMARK_TEMPLATES,
  cameraBrandLabel,
  isCameraBrand,
  type CameraBrand,
  type ExifMeta,
} from "@photrail/shared";
import { Watermark } from "./Watermark";

/**
 * 品牌水印 · EXIF 驱动自动化验收（QA 轮次 2）。
 *
 * 背景：上轮 QA（QA-REPORT-watermark-brand-logo.md，74 用例）只覆盖「用户在设置页手动
 * 选品牌」的渲染，没有任何用例命中「照片 EXIF 带品牌 → 水印显示对应 logo」这一主场景。
 * 本轮修复后渲染层品牌来源两级：exif.cameraBrand 优先，用户设置 cameraBrand 兜底。
 *
 * 样张口径与上传链路对齐（apps/api/internal/media/exif.go → media.exif JSON → 前端）：
 * - Canon：   { camera: "Canon EOS R5",      cameraBrand: "canon" }
 * - Sony：    { camera: "SONY ILCE-7M4",     cameraBrand: "sony" }
 * - Apple：   { camera: "Apple iPhone 15 Pro", cameraBrand: "apple" }
 * - 无品牌：  EXIF 缺 cameraBrand 字段（老照片 / 已剥离元数据 / 未内置品牌）
 */

// React 18 的 act 环境标记，避免并发渲染在断言前未提交
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** 全部可选品牌（不含「无品牌」空串），顺序与 CAMERA_BRAND_OPTIONS 一致 */
const BRANDS = CAMERA_BRAND_OPTIONS.filter((option) => option.id !== "").map(
  (option) => option.id,
);

const LEICA_TEMPLATE = WATERMARK_TEMPLATES.find((t) => t.family === "leica")!;
const HASSELBLAD_TEMPLATE = WATERMARK_TEMPLATES.find((t) => t.family === "hasselblad")!;

let container: HTMLDivElement;
let root: Root | null = null;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  root = null;
  container.remove();
});

function renderWatermark(props: Parameters<typeof Watermark>[0]) {
  if (!root) root = createRoot(container);
  act(() => {
    root!.render(<Watermark {...props} />);
  });
  return container;
}

/** 品牌角标是 Watermark 渲染的最后一层；返回 null 时最后一层是模版正文 */
function brandMark(container: HTMLElement): HTMLElement | null {
  const el = container.lastElementChild;
  return el instanceof HTMLElement && el.className.includes("max-w-[60%]") ? el : null;
}

/** 模版正文层（第一层）：水印机型 / 参数 / 版权 */
function watermarkBody(container: HTMLElement): Element | null {
  return container.firstElementChild;
}

/** 全尺寸（非 compact / micro）下品牌角标应落在的角落 class */
function expectedCornerClass(layout: string): string {
  if (["leica-mark", "leica-diagonal", "hasselblad-ledger"].includes(layout)) {
    return "right-7 top-7";
  }
  if (layout === "leica-frame") return "left-[14px] top-[14px]";
  return "left-7 top-7";
}

const BASE_PROPS = { template: "classic", username: "traveler" } as const;

describe("品牌水印 EXIF 驱动 · 自动化验收（QA 轮次 2）", () => {
  describe("AC-A 有品牌 EXIF 样张：显示对应品牌 logo（上轮 0 命中的主场景）", () => {
    it("Canon 样张（Canon EOS R5）：用户未设置品牌也显示 Canon logo", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        // 用户从未在设置页选过品牌（默认空串）——修复前这个场景永远无 logo
        cameraBrand: "",
        exif: { camera: "Canon EOS R5", cameraBrand: "canon", iso: "100" },
      });
      const mark_ = brandMark(c);
      expect(mark_, "带 Canon EXIF 的照片必须渲染品牌角标").not.toBeNull();
      expect(mark_!.getAttribute("aria-label")).toBe("Canon");
      expect(mark_!.querySelector("svg")).not.toBeNull();
    });

    it("Sony 样张（SONY ILCE-7M4）：显示 Sony logo", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: HASSELBLAD_TEMPLATE.id,
        cameraBrand: "",
        exif: { camera: "SONY ILCE-7M4", cameraBrand: "sony", iso: "200" },
      });
      const mark_ = brandMark(c);
      expect(mark_).not.toBeNull();
      expect(mark_!.getAttribute("aria-label")).toBe("Sony");
      expect(mark_!.querySelector("svg")).not.toBeNull();
    });

    it("Apple 样张（Apple iPhone 15 Pro）：apple 纳入白名单后显示 Apple logo", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
        exif: { camera: "Apple iPhone 15 Pro", cameraBrand: "apple" },
      });
      const mark_ = brandMark(c);
      expect(mark_, "iPhone 样张（apple 在白名单内）必须渲染品牌角标").not.toBeNull();
      expect(mark_!.getAttribute("aria-label")).toBe("Apple");
      expect(mark_!.querySelector("svg")).not.toBeNull();
    });

    // 全品牌矩阵：7 品牌 × logo / logo-text / text 三档 × 徕卡/哈苏两大模版系，
    // 品牌一律来自 EXIF（用户设置为空），验证「拍什么相机就显示什么 logo」。
    for (const template of [LEICA_TEMPLATE, HASSELBLAD_TEMPLATE]) {
      for (const brand of BRANDS) {
        for (const mark of ["logo", "logo-text", "text"] as const) {
          it(`${template.name} · EXIF ${brand} · ${mark}：角标按样式正确渲染`, () => {
            const c = renderWatermark({
              ...BASE_PROPS,
              template: template.id,
              cameraBrand: "",
              cameraBrandMark: mark,
              exif: { camera: "SAMPLE-1", cameraBrand: brand },
            });
            const mark_ = brandMark(c);
            expect(mark_, `EXIF 品牌 ${brand} 必须渲染角标`).not.toBeNull();
            const label = cameraBrandLabel(brand);

            const svg = mark_!.querySelector("svg");
            if (mark === "text") {
              expect(svg).toBeNull();
            } else {
              expect(svg, `${mark} 档必须画出品牌 logo 图标`).not.toBeNull();
              expect(Number(svg!.getAttribute("width"))).toBe(mark === "logo" ? 14 : 11);
            }
            if (mark === "logo") {
              expect(mark_!.getAttribute("aria-label")).toBe(label);
              expect(mark_!.textContent).toBe("");
            } else {
              expect(mark_!.textContent).toBe(label);
            }
            expect(mark_!.className).toContain(expectedCornerClass(template.layout));
          });
        }
      }
    }

    it("Make 缺失时 Model 兜底识别的品牌（ILCE → sony）同样走 exif.cameraBrand", () => {
      // 服务端 CameraBrandKey("", "ILCE-7CM2") = sony（Go 侧 TestCameraBrandKeyFromModelFallback 锁定），
      // 前端只认最终写入的 machine 值，这里验证渲染端到端口径一致。
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        exif: { camera: "ILCE-7CM2", cameraBrand: "sony" },
      });
      expect(brandMark(c)!.getAttribute("aria-label")).toBe("Sony");
    });
  });

  describe("AC-B EXIF 品牌优先：照片品牌盖过用户设置", () => {
    it("EXIF canon + 用户设置 nikon：按照片显示 Canon（拍什么相机用什么 logo）", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "nikon",
        cameraBrandMark: "logo",
        exif: { camera: "Canon EOS R5", cameraBrand: "canon" },
      });
      const mark_ = brandMark(c)!;
      expect(mark_).not.toBeNull();
      expect(mark_.getAttribute("aria-label")).toBe("Canon");
      expect(mark_.textContent).toBe("");
    });

    it("EXIF 品牌白名单外（panasonic）+ 用户未设置：整块降级不渲染", () => {
      // 接口回包不可信：脏值经 unknown 断言显式引入，模拟白名单外品牌真的写进了 exif
      const dirtyExif = {
        camera: "Panasonic DC-S5M2",
        cameraBrand: "panasonic",
      } as unknown as ExifMeta;
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
        exif: dirtyExif,
      });
      expect(brandMark(c)).toBeNull();
      expect(c.querySelector("svg")).toBeNull();
    });

    it("EXIF 品牌白名单外 + 用户设置了 nikon：回退用户设置渲染 Nikon", () => {
      const dirtyExif = {
        camera: "Panasonic DC-S5M2",
        cameraBrand: "panasonic",
      } as unknown as ExifMeta;
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "nikon",
        cameraBrandMark: "text",
        exif: dirtyExif,
      });
      const mark_ = brandMark(c)!;
      expect(mark_).not.toBeNull();
      expect(mark_.textContent).toBe("Nikon");
      expect(mark_.querySelector("svg")).toBeNull();
    });

    it("EXIF 品牌非法值（大小写偏差 Canon）：isCameraBrand 拒绝后回退用户设置", () => {
      const dirtyExif = { cameraBrand: "Canon" } as unknown as ExifMeta;
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "fujifilm",
        cameraBrandMark: "logo",
        exif: dirtyExif,
      });
      const mark_ = brandMark(c)!;
      expect(mark_.getAttribute("aria-label")).toBe("Fujifilm");
    });
  });

  describe("AC-C 无品牌 EXIF：优雅降级，输出与旧版本一致", () => {
    it("EXIF 无 cameraBrand 字段（老照片）+ 用户未设置：无角标、无 svg、无报错", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
        exif: { camera: "Canon EOS R5", iso: "100", shutter: "1/500s" },
      });
      expect(brandMark(c)).toBeNull();
      expect(c.querySelector("svg")).toBeNull();
      // 正文照常：机型行仍来自 exif.camera
      expect(c.textContent).toContain("Canon EOS R5");
    });

    it("exif.cameraBrand 为空串：视为无品牌，不渲染", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
        exif: { cameraBrand: "" },
      });
      expect(brandMark(c)).toBeNull();
    });

    it("exif 为空对象（EXIF 解析失败）：正文回落作者名，无角标", () => {
      const c = renderWatermark({
        username: "traveler",
        displayName: "旅人小行",
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
        exif: {},
      });
      expect(brandMark(c)).toBeNull();
      expect(c.textContent).toContain("旅人小行");
      expect(c.textContent).toContain("©");
    });

    it("exif 未传（旧调用方）：渲染结果与「exif 为空对象」逐字节一致", () => {
      const withEmptyExif = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
        exif: {},
      });
      const emptyHtml = withEmptyExif.innerHTML;
      act(() => root!.unmount());
      root = null;
      const without = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
      });
      expect(without.innerHTML).toBe(emptyHtml);
    });

    it("无 EXIF 品牌 + 用户设置了品牌：回退路径照常渲染（用户设置仍有效）", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "leica",
        cameraBrandMark: "logo-text",
        exif: { camera: "Canon EOS R5" },
      });
      const mark_ = brandMark(c)!;
      expect(mark_.textContent).toBe("Leica");
      expect(mark_.querySelector("svg")).not.toBeNull();
    });

    it("EXIF 无品牌时角标层输出与修复前口径一致：cameraBrand 未传与空串逐字节一致", () => {
      const withEmpty = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
        exif: { camera: "RICOH GR III" },
      });
      const emptyHtml = withEmpty.innerHTML;
      act(() => root!.unmount());
      root = null;
      const without = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        exif: { camera: "RICOH GR III" },
      });
      expect(without.innerHTML).toBe(emptyHtml);
    });
  });

  describe("AC-D 水印基础功能回归（品牌层不破坏正文）", () => {
    it("显示品牌角标时，正文机型 / 参数 / 版权三行照常", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
        exif: { camera: "Canon EOS R5", cameraBrand: "canon", aperture: "f/2.8", iso: "100" },
      });
      const body = watermarkBody(c)!;
      expect(body.textContent).toContain("Canon EOS R5");
      expect(body.textContent).toContain("f/2.8");
      expect(body.textContent).toContain("ISO 100");
      expect(body.textContent).toContain("©");
      expect(body.textContent).toContain("@traveler");
    });

    it("正文层不受品牌层影响：无 aria-label，品牌只出现在角标层", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
        exif: { cameraBrand: "canon" },
      });
      expect(watermarkBody(c)!.getAttribute("aria-label")).toBeNull();
      expect(brandMark(c)!.getAttribute("aria-label")).toBe("Canon");
    });

    it("enabled=false：即使 EXIF 带品牌也整个水印不渲染", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
        enabled: false,
        exif: { cameraBrand: "canon" },
      });
      expect(c.innerHTML).toBe("");
    });

    it("「不添加水印」模版（layout=none）：EXIF 带品牌也不渲染", () => {
      const noneTemplate = WATERMARK_TEMPLATES.find((t) => t.layout === "none")!;
      const c = renderWatermark({
        ...BASE_PROPS,
        template: noneTemplate.id,
        cameraBrand: "",
        exif: { cameraBrand: "canon" },
      });
      expect(c.innerHTML).toBe("");
    });

    // 全模版覆盖：EXIF 品牌在每一套非 none 模版下位置正确（与用户设置同一条 brandCorner 映射）
    for (const template of WATERMARK_TEMPLATES) {
      if (template.layout === "none") continue;
      it(`EXIF 品牌 sony · ${template.name}：角标位置 = ${expectedCornerClass(template.layout)}`, () => {
        const c = renderWatermark({
          ...BASE_PROPS,
          template: template.id,
          cameraBrand: "",
          cameraBrandMark: "logo-text",
          exif: { cameraBrand: "sony" },
        });
        const mark_ = brandMark(c)!;
        expect(mark_).not.toBeNull();
        expect(mark_.className).toContain(expectedCornerClass(template.layout));
        expect(mark_.textContent).toBe("Sony");
      });
    }

    it("EXIF 品牌角标随 micro / compact / 默认三档缩放", () => {
      const sizes: Array<[boolean | undefined, number]> = [
        [true, 3],
        [false, 6],
        [undefined, 11],
      ];
      for (const [small, expected] of sizes) {
        const c = renderWatermark({
          ...BASE_PROPS,
          template: LEICA_TEMPLATE.id,
          cameraBrand: "",
          cameraBrandMark: "logo-text",
          exif: { cameraBrand: "nikon" },
          ...(small === undefined ? {} : small ? { micro: true } : { compact: true }),
        });
        const svg = brandMark(c)!.querySelector("svg");
        expect(Number(svg!.getAttribute("width"))).toBe(expected);
        act(() => root!.unmount());
        root = null;
      }
    });
  });

  describe("AC-E 契约：shared 白名单覆盖全部 EXIF 内置品牌（防静默丢弃）", () => {
    it("七个品牌机器值全部通过 isCameraBrand，EXIF 写入后前端必然可渲染", () => {
      for (const brand of BRANDS) {
        expect(isCameraBrand(brand)).toBe(true);
        expect(cameraBrandLabel(brand)).not.toBe("");
      }
    });

    it("ExifMeta 契约：cameraBrand 字段存在于 exif 契约上（TS 编译期锁定，字段改名此文件先报错）", () => {
      // 若 ExifMeta 去掉 cameraBrand 字段，这里将无法通过编译——契约断言真 stood 住
      const exif: ExifMeta = { camera: "Apple iPhone 15 Pro", cameraBrand: "apple" };
      expect(isCameraBrand(exif.cameraBrand)).toBe(true);
    });
  });
});

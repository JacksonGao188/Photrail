import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  CAMERA_BRAND_OPTIONS,
  WATERMARK_TEMPLATES,
  cameraBrandLabel,
  isCameraBrand,
  normalizeCameraBrandMark,
  type CameraBrand,
  type CameraBrandMark,
  type ExifMeta,
} from "@photrail/shared";
import { Watermark } from "./Watermark";

// React 18 的 act 环境标记，避免并发渲染在断言前未提交
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** 全部可选品牌（不含「无品牌」空串），顺序与 CAMERA_BRAND_OPTIONS 一致 */
const BRANDS = CAMERA_BRAND_OPTIONS.filter((option) => option.id !== "").map(
  (option) => option.id,
);
const MARKS: CameraBrandMark[] = ["logo", "logo-text", "text"];

/** 各模版系取一套代表模版：徕卡系 / 哈苏系各一，覆盖两大排版家族 */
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
  // 同一用例内多次渲染时复用同一个 root，避免对已挂载容器重复 createRoot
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

/** 全尺寸（非 compact / micro）下品牌角标应落在的角落 class */
function expectedCornerClass(layout: string): string {
  if (["leica-mark", "leica-diagonal", "hasselblad-ledger"].includes(layout)) {
    return "right-7 top-7";
  }
  if (layout === "leica-frame") return "left-[14px] top-[14px]";
  return "left-7 top-7";
}

const BASE_PROPS = { template: "classic", username: "traveler" } as const;

describe("水印品牌 logo · 自动化验收", () => {
  describe("AC-1 多品牌场景：6 品牌 × 3 品牌位样式 × 徕卡/哈苏两大模版系", () => {
    for (const template of [LEICA_TEMPLATE, HASSELBLAD_TEMPLATE]) {
      for (const brand of BRANDS) {
        for (const mark of MARKS) {
          it(`${template.name} · ${brand} · ${mark}：品牌角标按样式正确渲染`, () => {
            const c = renderWatermark({
              ...BASE_PROPS,
              template: template.id,
              cameraBrand: brand,
              cameraBrandMark: mark,
              exif: { camera: "ILCE-7M4", iso: "100" },
            });

            const mark_ = brandMark(c);
            expect(mark_, "品牌角标必须渲染").not.toBeNull();
            const label = cameraBrandLabel(brand);

            // glyph：logo / logo-text 两档画图标，text 档不画
            const svg = mark_!.querySelector("svg");
            if (mark === "text") {
              expect(svg).toBeNull();
            } else {
              expect(svg, `${mark} 档必须画出品牌 logo 图标`).not.toBeNull();
              // 全尺寸：logo 独占档放大到 14，logo-text 档 11
              expect(Number(svg!.getAttribute("width"))).toBe(mark === "logo" ? 14 : 11);
            }

            // 文字与无障碍文案：logo 档只留 aria-label；logo-text / text 档写品牌名
            if (mark === "logo") {
              expect(mark_!.getAttribute("aria-label")).toBe(label);
              expect(mark_!.textContent).toBe("");
            } else {
              expect(mark_!.textContent).toBe(label);
            }

            // 角标避开模版文字所在的留白区
            expect(mark_!.className).toContain(expectedCornerClass(template.layout));

            // 模版正文照常渲染，EXIF 机型号出现在水印上
            expect(c.textContent).toContain("ILCE-7M4");
          });
        }
      }
    }

    it("七个品牌的自绘 logo 图标两两不同（可区分）", () => {
      const glyphHtml = new Set<string>();
      for (const brand of BRANDS) {
        const c = renderWatermark({
          ...BASE_PROPS,
          template: LEICA_TEMPLATE.id,
          cameraBrand: brand,
          cameraBrandMark: "logo",
        });
        const svg = brandMark(c)!.querySelector("svg");
        expect(svg).not.toBeNull();
        glyphHtml.add(svg!.outerHTML);
      }
      expect(glyphHtml.size).toBe(BRANDS.length);
    });
  });

  describe("AC-2 缺失品牌场景：优雅降级，输出与旧版本一致", () => {
    it("cameraBrand 为空串：无任何品牌角标，水印正文照常", () => {
      const c = renderWatermark({ ...BASE_PROPS, cameraBrand: "" });
      expect(brandMark(c)).toBeNull();
      expect(c.querySelector("svg")).toBeNull();
      expect(c.textContent).not.toContain("Canon");
    });

    it("cameraBrand 未传（旧调用方）：渲染结果与空串逐字节一致", () => {
      const withEmpty = renderWatermark({ ...BASE_PROPS, cameraBrand: "" });
      const emptyHtml = withEmpty.innerHTML;
      act(() => root!.unmount());
      root = null;
      const without = renderWatermark(BASE_PROPS);
      expect(without.innerHTML).toBe(emptyHtml);
    });

    it.each(["Panasonic", "CANON", " canon ", "panasonic"])(
      "非法品牌值 %s：整块角标不渲染（白名单外一律降级）",
      (dirty) => {
        const c = renderWatermark({
          ...BASE_PROPS,
          cameraBrand: dirty,
          cameraBrandMark: "logo",
        });
        expect(brandMark(c)).toBeNull();
        expect(c.querySelector("svg")).toBeNull();
      },
    );

    it.each(["bogus", undefined])(
      "cameraBrandMark=%s：回落到默认样式 logo（只画图标 + aria-label）",
      (dirtyMark) => {
        const c = renderWatermark({
          ...BASE_PROPS,
          template: LEICA_TEMPLATE.id,
          cameraBrand: "canon",
          cameraBrandMark: dirtyMark,
        });
        const mark_ = brandMark(c)!;
        expect(mark_.querySelector("svg")).not.toBeNull();
        expect(mark_.getAttribute("aria-label")).toBe("Canon");
        expect(mark_.textContent).toBe("");
      },
    );

    it("水印关闭（enabled=false）时即使选了品牌也不渲染任何水印", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        cameraBrand: "canon",
        cameraBrandMark: "logo",
        enabled: false,
      });
      expect(c.innerHTML).toBe("");
    });

    it("「不添加水印」模版（layout=none）下品牌角标同样不渲染", () => {
      const noneTemplate = WATERMARK_TEMPLATES.find((t) => t.layout === "none")!;
      const c = renderWatermark({
        ...BASE_PROPS,
        template: noneTemplate.id,
        cameraBrand: "canon",
        cameraBrandMark: "logo",
      });
      expect(c.innerHTML).toBe("");
    });

    it("EXIF 无机型号（老照片 / 已剥离元数据）：正文回落到作者名，不报错", () => {
      const c = renderWatermark({
        username: "traveler",
        displayName: "旅人小行",
        template: LEICA_TEMPLATE.id,
        cameraBrand: "",
      });
      expect(c.textContent).toContain("旅人小行");
      expect(c.textContent).toContain("@traveler");
      expect(c.textContent).toContain("©");
    });

    it("照片 EXIF 带品牌：优先于用户手动品牌显示对应 logo", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "canon", // 用户手动选了 canon，但照片 EXIF 是 nikon
        cameraBrandMark: "logo-text",
        exif: { camera: "NIKON Z 6_2", cameraBrand: "nikon" },
      });
      const mark_ = brandMark(c)!;
      expect(mark_).not.toBeNull();
      expect(mark_.textContent).toBe("Nikon");
      expect(mark_.querySelector("svg")).not.toBeNull();
    });

    it.each([
      ["nikon", "Nikon"],
      ["sony", "Sony"],
      ["fujifilm", "Fujifilm"],
      ["leica", "Leica"],
      ["dji", "DJI"],
    ] as const)("照片 EXIF 品牌 %s：即使手动选了 canon 也以照片为准", (exifBrand, label) => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "canon",
        cameraBrandMark: "logo-text",
        exif: { cameraBrand: exifBrand },
      });
      expect(brandMark(c)!.textContent).toBe(label);
    });

    it("照片 EXIF 无品牌、用户手动选了品牌：手动品牌兕底生效", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "leica",
        cameraBrandMark: "logo-text",
        exif: { camera: "" }, // 照片缺品牌（EXIF 被剥离）
      });
      const mark_ = brandMark(c)!;
      expect(mark_).not.toBeNull();
      expect(mark_.textContent).toBe("Leica");
    });

    it("照片 EXIF 无品牌且未手动选择：不渲染品牌角标，不报错", () => {
      const c = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        exif: { camera: "" },
      });
      expect(brandMark(c)).toBeNull();
      expect(c.querySelector("svg")).toBeNull();
      expect(c.textContent).toContain("@traveler");
    });

    it("照片 EXIF 品牌为非法值：视为无品牌，回落到手动品牌 / 降级", () => {
      // 接口回包不可信：脏值经 unknown 断言显式引入（类型系统不会放行白名单外品牌）
      const dirtyExif = { cameraBrand: "panasonic" } as unknown as ExifMeta;
      const dirty = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        exif: dirtyExif, // 白名单外
      });
      expect(brandMark(dirty)).toBeNull();

      const fallback = renderWatermark({
        ...BASE_PROPS,
        template: LEICA_TEMPLATE.id,
        cameraBrand: "dji",
        cameraBrandMark: "logo-text",
        exif: dirtyExif,
      });
      expect(brandMark(fallback)!.textContent).toBe("DJI");
    });
  });

  describe("AC-3 全模版覆盖：21 套模版下品牌角标位置正确", () => {
    for (const template of WATERMARK_TEMPLATES) {
      if (template.layout === "none") continue;
      it(`${template.name}：角标位置 = ${expectedCornerClass(template.layout)}`, () => {
        const c = renderWatermark({
          ...BASE_PROPS,
          template: template.id,
          cameraBrand: "nikon",
          cameraBrandMark: "logo-text",
        });
        const mark_ = brandMark(c)!;
        expect(mark_).not.toBeNull();
        expect(mark_.className).toContain(expectedCornerClass(template.layout));
        expect(mark_.textContent).toBe("Nikon");
      });
    }
  });

  describe("AC-4 三档尺寸适配：品牌角标随 micro / compact / 默认缩放", () => {
    it("logo-text 档图标尺寸 3 / 6 / 11", () => {
      const sizes: Array<[boolean | undefined, number]> = [
        [true, 3],
        [false, 6],
        [undefined, 11],
      ];
      for (const [small, expected] of sizes) {
        const c = renderWatermark({
          ...BASE_PROPS,
          cameraBrand: "leica",
          cameraBrandMark: "logo-text",
          ...(small === undefined ? {} : small ? { micro: true } : { compact: true }),
        });
        const svg = brandMark(c)!.querySelector("svg");
        expect(Number(svg!.getAttribute("width"))).toBe(expected);
        act(() => root!.unmount());
        root = null;
      }
    });

    it("logo 独占档图标尺寸 5 / 9 / 14", () => {
      const sizes: Array<[boolean | undefined, number]> = [
        [true, 5],
        [false, 9],
        [undefined, 14],
      ];
      for (const [small, expected] of sizes) {
        const c = renderWatermark({
          ...BASE_PROPS,
          cameraBrand: "dji",
          cameraBrandMark: "logo",
          ...(small === undefined ? {} : small ? { micro: true } : { compact: true }),
        });
        const svg = brandMark(c)!.querySelector("svg");
        expect(Number(svg!.getAttribute("width"))).toBe(expected);
        act(() => root!.unmount());
        root = null;
      }
    });
  });

  describe("AC-5 共享包品牌表完整性（前端/后端共用的单一事实源）", () => {
    it("品牌白名单：严格小写的 7 个机器值 + 空串合法，其余全部拒绝", () => {
      for (const brand of BRANDS) expect(isCameraBrand(brand)).toBe(true);
      expect(isCameraBrand("")).toBe(true);
      expect(isCameraBrand("Canon")).toBe(false);
      expect(isCameraBrand(" canon ")).toBe(false);
      expect(isCameraBrand("panasonic")).toBe(false);
      expect(isCameraBrand(123)).toBe(false);
      expect(isCameraBrand(null)).toBe(false);
      expect(isCameraBrand(undefined)).toBe(false);
    });

    it("品牌机器值 → 展示文案映射正确；无品牌与未知值映射为空串", () => {
      expect(cameraBrandLabel("canon")).toBe("Canon");
      expect(cameraBrandLabel("nikon")).toBe("Nikon");
      expect(cameraBrandLabel("sony")).toBe("Sony");
      expect(cameraBrandLabel("fujifilm")).toBe("Fujifilm");
      expect(cameraBrandLabel("leica")).toBe("Leica");
      expect(cameraBrandLabel("dji")).toBe("DJI");
      expect(cameraBrandLabel("apple")).toBe("Apple");
      expect(cameraBrandLabel("")).toBe("");
      expect(cameraBrandLabel("panasonic")).toBe("");
      expect(cameraBrandLabel(null)).toBe("");
    });

    it("品牌位样式白名单与默认值回落：非法值一律归一化为 logo", () => {
      expect(normalizeCameraBrandMark("logo")).toBe("logo");
      expect(normalizeCameraBrandMark("logo-text")).toBe("logo-text");
      expect(normalizeCameraBrandMark("text")).toBe("text");
      expect(normalizeCameraBrandMark(undefined)).toBe("logo");
      expect(normalizeCameraBrandMark(null)).toBe("logo");
      expect(normalizeCameraBrandMark("")).toBe("logo");
      expect(normalizeCameraBrandMark("icon")).toBe("logo");
    });

    it("选项表自洽：机器值唯一、每项都有展示名、与类型一致", () => {
      const ids = CAMERA_BRAND_OPTIONS.map((o) => o.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const option of CAMERA_BRAND_OPTIONS) {
        expect(option.label.length).toBeGreaterThan(0);
        expect(isCameraBrand(option.id)).toBe(true);
      }
      expect(BRANDS.length).toBe(7);
    });
  });
});

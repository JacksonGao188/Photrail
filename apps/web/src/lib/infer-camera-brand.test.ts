import { describe, expect, it } from "vitest";
import {
  CAMERA_BRAND_OPTIONS,
  type CameraBrand,
  inferCameraBrand,
} from "@photrail/shared";

const BRANDS = CAMERA_BRAND_OPTIONS.filter((o) => o.id !== "").map((o) => o.id);

describe("inferCameraBrand · 品牌识别兜底（Make → Model → 文件名）", () => {
  it("EXIF Make 命中白名单品牌：大小写 / 空白不敏感", () => {
    expect(inferCameraBrand({ make: "Canon" })).toBe("canon");
    expect(inferCameraBrand({ make: "canon" })).toBe("canon");
    expect(inferCameraBrand({ make: "NIKON" })).toBe("nikon");
    expect(inferCameraBrand({ make: "SONY" })).toBe("sony");
    expect(inferCameraBrand({ make: "FUJIFILM" })).toBe("fujifilm");
    expect(inferCameraBrand({ make: "Leica" })).toBe("leica");
    expect(inferCameraBrand({ make: "DJI" })).toBe("dji");
    // apple 已随 019 号迁移纳入白名单：iPhone 样张（Make=Apple）直接命中
    expect(inferCameraBrand({ make: "Apple" })).toBe("apple");
  });

  it("EXIF Make 带公司后缀噪音：NIKON CORPORATION 等仍命中", () => {
    expect(inferCameraBrand({ make: "NIKON CORPORATION" })).toBe("nikon");
    expect(inferCameraBrand({ make: "Canon Canon" })).toBe("canon");
  });

  it("Make 是白名单外品牌（panasonic / ricoh 等）：降级为空串，不误入渲染白名单", () => {
    expect(inferCameraBrand({ make: "Panasonic" })).toBe("");
    expect(inferCameraBrand({ make: "RICOH IMAGING COMPANY, LTD." })).toBe("");
    expect(inferCameraBrand({ make: "GoPro" })).toBe("");
    expect(inferCameraBrand({ make: "Hasselblad" })).toBe("");
    expect(inferCameraBrand({ make: "PENTAX" })).toBe("");
    expect(inferCameraBrand({ make: "OM Digital Solutions" })).toBe("");
  });

  it("Make 未命中时用 Model 兜底：品牌前缀 / 典型机型命名", () => {
    expect(inferCameraBrand({ make: "", model: "Canon EOS R5" })).toBe("canon");
    expect(inferCameraBrand({ model: "ILCE-7M4" })).toBe("sony");
    expect(inferCameraBrand({ model: "α7 IV" })).toBe("sony");
    expect(inferCameraBrand({ model: "NIKON Z 6_2" })).toBe("nikon");
    expect(inferCameraBrand({ model: "Z 6_2" })).toBe("nikon");
    expect(inferCameraBrand({ model: "EOS R6 Mark II" })).toBe("canon");
    expect(inferCameraBrand({ model: "X100V" })).toBe("fujifilm");
    expect(inferCameraBrand({ model: "Mavic 3 Pro" })).toBe("dji");
    expect(inferCameraBrand({ model: "Leica Q3" })).toBe("leica");
  });

  it("Make / Model 都没有时用文件名兜底：出厂默认命名前缀", () => {
    expect(inferCameraBrand({ filename: "IMG_1234.jpg" })).toBe("canon");
    expect(inferCameraBrand({ filename: "DSC_5320.NEF" })).toBe("nikon");
    expect(inferCameraBrand({ filename: "DSCF6123.JPG" })).toBe("fujifilm");
    expect(inferCameraBrand({ filename: "DSC06421.jpg" })).toBe("sony");
    expect(inferCameraBrand({ filename: "DJI_0301.MP4" })).toBe("dji");
    expect(inferCameraBrand({ filename: "L1004321.JPG" })).toBe("leica");
  });

  it("优先级：Make > Model > 文件名", () => {
    expect(inferCameraBrand({ make: "Canon", model: "ILCE-7M4", filename: "DJI_0001.JPG" })).toBe("canon");
    expect(inferCameraBrand({ make: "", model: "ILCE-7M4", filename: "IMG_0001.jpg" })).toBe("sony");
  });

  it("全无线索：返回空串（无品牌降级），不抛错", () => {
    expect(inferCameraBrand({})).toBe("");
    expect(inferCameraBrand({ make: "", model: "", filename: "" })).toBe("");
    expect(inferCameraBrand({ make: null, model: null, filename: null })).toBe("");
    expect(inferCameraBrand({ filename: "vacation-photo.jpg" })).toBe("");
    expect(inferCameraBrand({ filename: "screenshot-2026-02-24.png" })).toBe("");
    expect(inferCameraBrand({ model: "SK-R2 robot arm" })).toBe("");
  });

  it("识别结果全部落在品牌白名单内（渲染层可直接使用）", () => {
    const probes: Array<Parameters<typeof inferCameraBrand>[0]> = [
      { make: "Canon" },
      { make: "NIKON CORPORATION" },
      { model: "ILCE-7M4" },
      { model: "Mavic 3 Pro" },
      { filename: "IMG_0001.jpg" },
      { filename: "DJI_0999.JPG" },
      { filename: "unknown.jpg" },
    ];
    for (const probe of probes) {
      const brand = inferCameraBrand(probe);
      expect(brand === "" || (BRANDS as string[]).includes(brand)).toBe(true);
    }
  });

  it("类型约束：返回值是 CameraBrand（含空串）", () => {
    const brand: CameraBrand = inferCameraBrand({ make: "Canon" });
    expect(brand).toBe("canon");
  });
});

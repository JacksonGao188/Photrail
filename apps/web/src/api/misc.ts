import type {
  CameraBrand,
  CameraBrandMark,
  ThemeOption,
  UserWatermarkConfig,
  WatermarkConfig,
  WatermarkTemplate,
} from "@photrail/shared";
import { request } from "@/api/client";

/** 后端下发的品牌位样式选项（与 packages/shared 的 CAMERA_BRAND_MARK_OPTIONS 同源） */
export interface CameraBrandMarkOption {
  id: CameraBrandMark;
  label: string;
  description: string;
}

/** 后端下发的相机品牌选项（与 packages/shared 的 CAMERA_BRAND_OPTIONS 同源） */
export interface CameraBrandOption {
  id: CameraBrand;
  label: string;
}

/**
 * 可选水印模版列表由后端下发（与 packages/shared 的 WATERMARK_TEMPLATES 同源）。
 * cameraBrands / cameraBrandMarks 是追加下发的选项列表，缺失时前端回退到共享包常量。
 */
export function fetchWatermarkTemplates() {
  return request<{
    templates: WatermarkTemplate[];
    cameraBrands?: CameraBrandOption[];
    cameraBrandMarks?: CameraBrandMarkOption[];
  }>("/watermarks/templates");
}

/** 读取当前登录用户的水印配置：模版、开关与 gender（male → 男 / female → 女） */
export function fetchWatermarkConfig() {
  return request<{ config: UserWatermarkConfig }>("/watermarks/config");
}

/** 保存水印配置：切换模版、开关水印都走这里，只更新传入的字段 */
export function saveWatermarkConfig(patch: Partial<WatermarkConfig>) {
  return request<{ config: UserWatermarkConfig }>("/watermarks/config", {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

/** 主题色定义由后端下发，保证前后端主题列表一致 */
export function fetchThemes() {
  return request<{ themes: ThemeOption[] }>("/themes");
}

export function health() {
  return request<Record<string, unknown>>("/health");
}

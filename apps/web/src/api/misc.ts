import type { ThemeOption, UserWatermarkConfig, WatermarkConfig, WatermarkTemplate } from "@trailog/shared";
import { request } from "@/api/client";

/** 可选水印模版列表由后端下发（与 packages/shared 的 WATERMARK_TEMPLATES 同源） */
export function fetchWatermarkTemplates() {
  return request<{ templates: WatermarkTemplate[] }>("/watermarks/templates");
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

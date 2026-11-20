import type { ThemeOption, WatermarkTemplate } from "@trailog/shared";
import { request } from "@/api/client";

export function fetchWatermarks() {
  return request<{ items: WatermarkTemplate[] }>("/watermarks");
}

/** 主题色定义由后端下发，保证前后端主题列表一致 */
export function fetchThemes() {
  return request<{ themes: ThemeOption[] }>("/themes");
}

export function health() {
  return request<Record<string, unknown>>("/health");
}

import type { WatermarkTemplate } from "@trailog/shared";
import { request } from "@/api/client";

export function fetchWatermarks() {
  return request<{ items: WatermarkTemplate[] }>("/watermarks");
}

export function health() {
  return request<Record<string, unknown>>("/health");
}

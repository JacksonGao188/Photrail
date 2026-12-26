import clsx from "clsx";
import { PHOTO_FILTERS } from "@photrail/shared";
import type { ClassValue } from "clsx";
import { getStoredLocale, translate } from "@/i18n/LocaleContext";

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

export function filterClass(id: string | undefined): string {
  if (!id || id === "original") return "";
  return `filter-${id}`;
}

export function filterCss(id: string | undefined): string {
  return PHOTO_FILTERS.find((f) => f.id === id)?.css || "none";
}

export function formatDate(value: string | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

const EN_MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatChineseDate(value: string | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const locale = getStoredLocale();
  const month = locale === "en" ? EN_MONTHS_SHORT[d.getMonth()] : String(d.getMonth() + 1);
  return translate(locale, "shell.date.monthDay", { month, day: d.getDate() });
}

export function timeAgo(value: string | undefined): string {
  if (!value) return "";
  const then = new Date(value).getTime();
  if (Number.isNaN(then)) return "";
  const locale = getStoredLocale();
  const diff = Math.max(0, Date.now() - then);
  const min = Math.floor(diff / 60000);
  if (min < 1) return translate(locale, "shell.time.justNow");
  if (min < 60) return translate(locale, "shell.time.minutesAgo", { count: min });
  const hours = Math.floor(min / 60);
  if (hours < 24) return translate(locale, "shell.time.hoursAgo", { count: hours });
  const days = Math.floor(hours / 24);
  if (days < 30) return translate(locale, "shell.time.daysAgo", { count: days });
  return formatDate(value);
}

export function initials(name: string): string {
  const fallback = translate(getStoredLocale(), "shell.avatar.fallback");
  if (!name) return fallback;
  return Array.from(name.trim())[0] ?? fallback;
}

// 主题不使用渐变，封面与头像兜底统一为暖灰墨色
const COVER_COLORS = [
  "#35322c",
  "#2b2925",
  "#3f3b34",
  "#24221f",
  "#45413a",
  "#1f1e1b",
];

export function gradientFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return COVER_COLORS[Math.abs(hash) % COVER_COLORS.length];
}

export function coverFallback(seed: string): string {
  // 供 SmartImage 加载失败时作为背景
  return gradientFor(seed);
}

export function parsePolyline(polyline: string): { lng: number; lat: number }[] {
  if (!polyline) return [];
  return polyline
    .split(";")
    .map((pair) => pair.split(",").map(Number))
    .filter(([lng, lat]) => Number.isFinite(lng) && Number.isFinite(lat))
    .map(([lng, lat]) => ({ lng, lat }));
}

export function readVideoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const d = Number.isFinite(video.duration) ? video.duration : 0;
      URL.revokeObjectURL(url);
      resolve(d);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(0);
    };
    video.src = url;
  });
}

/**
 * 将滤镜效果烘焙进图片，供上传使用。
 * 原图会单独上传，服务端从原图提取 EXIF。
 */
export async function bakeFilter(file: File, cssFilter: string, maxSize = 2400): Promise<Blob> {
  if (!cssFilter || cssFilter === "none") return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.filter = cssFilter;
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.92),
    );
    return blob ?? file;
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * 上传前把照片缩到长边 maxSize，避免把相机原图直接作为列表展示图。
 * 原图会单独作为 original 上传，画质与 EXIF 仍然保留。
 */
export async function downscaleImage(file: File, maxSize = 2560, quality = 0.86): Promise<File> {
  if (file.type === "image/gif") return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const longEdge = Math.max(img.naturalWidth, img.naturalHeight);
    if (longEdge <= maxSize && file.size <= 1.5 * 1024 * 1024) return file;
    const scale = Math.min(1, maxSize / longEdge);
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", quality),
    );
    if (!blob) return file;
    return fileToFile(blob, `${file.name.replace(/\.[^.]+$/, "")}.jpg`);
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export function fileToFile(blob: Blob, name: string): File {
  return new File([blob], name, { type: blob.type || "image/jpeg" });
}

/**
 * 将图片居中裁剪为正方形并缩放，用于头像上传。
 * 处理失败时原样返回，交由上传接口做最终校验。
 */
export async function squareAvatar(file: File, maxSize = 512): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const size = Math.max(1, Math.min(maxSize, side));
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(
      img,
      (img.naturalWidth - side) / 2,
      (img.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.9),
    );
    if (!blob) return file;
    return fileToFile(blob, "avatar.jpg");
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

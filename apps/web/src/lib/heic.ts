/**
 * Apple 照片辅助：HEIC 预览转换、EXIF 提取与实况照片配对。
 * heic2any / exifr 都按需加载，避免普通用户首屏下载 HEIC 解码器。
 */

import { inferCameraBrand } from "@photrail/shared";
import { getStoredLocale, translate } from "@/i18n/LocaleContext";

export function isHeicFile(file: File): boolean {
  return /\.(heic|heif)$/i.test(file.name) || /^image\/hei[cf]/i.test(file.type);
}

/** 实况照片的动态片段通常是与静帧同名的 .mov */
export function isLivePhotoVideo(file: File): boolean {
  return /\.mov$/i.test(file.name) || file.type === "video/quicktime";
}

export function fileStem(name: string): string {
  return name.replace(/\.[^.]+$/, "").trim().toLowerCase();
}

/**
 * 判断 HEIC 是否像实况照片的静帧。
 * Apple 会在 MakerNote 的 ContentIdentifier（tag 0x0011）里写一个 UUID，
 * 普通 HEIC 静帧没有这个字段。只用于提示用户补选 MOV，不参与是否可播放的判断。
 */
export async function looksLikeLivePhoto(file: File): Promise<boolean> {
  if (!isHeicFile(file)) return false;
  try {
    const head = await file.slice(0, 1024 * 1024).arrayBuffer();
    const text = new TextDecoder("latin1").decode(new Uint8Array(head));
    return /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i.test(text);
  } catch {
    return false;
  }
}

/** 把 HEIC/HEIF 转成浏览器可显示、后端可校验的 JPEG。 */
export async function convertHeicToJpeg(file: File): Promise<File> {
  const { default: heic2any } = await import("heic2any");
  const output = await heic2any({
    blob: file,
    toType: "image/jpeg",
    quality: 0.92,
  });
  const blob = Array.isArray(output) ? output[0] : output;
  if (!blob) throw new Error(translate(getStoredLocale(), "create.heic.convertFailed"));

  return new File([blob], file.name.replace(/\.(heic|heif)$/i, ".jpg"), {
    type: "image/jpeg",
    lastModified: file.lastModified,
  });
}

type ExifrData = {
  Make?: unknown;
  Model?: unknown;
  LensModel?: unknown;
  Software?: unknown;
  ISO?: unknown;
  FNumber?: unknown;
  ExposureTime?: unknown;
  FocalLength?: unknown;
  DateTimeOriginal?: unknown;
  CreateDate?: unknown;
  ModifyDate?: unknown;
  latitude?: unknown;
  longitude?: unknown;
};

function first(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

function text(value: unknown): string | undefined {
  const v = first(value);
  if (typeof v === "string") {
    const t = v.trim();
    return t || undefined;
  }
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return undefined;
}

function numeric(value: unknown): number | undefined {
  const v = first(value);
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim()) {
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

function trimNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

function shutterText(value: unknown): string | undefined {
  const raw = first(value);
  if (typeof raw === "string" && raw.includes("/")) {
    const t = raw.trim();
    return t ? `${t}s` : undefined;
  }
  const n = numeric(raw);
  if (n === undefined || n <= 0) return undefined;
  if (n >= 1) return `${trimNumber(n)}s`;
  return `1/${Math.round(1 / n)}s`;
}

function dateText(value: unknown): string | undefined {
  const raw = first(value);
  const date = raw instanceof Date ? raw : typeof raw === "string" ? new Date(raw) : null;
  if (!date || Number.isNaN(date.getTime())) return undefined;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * 从 HEIC 中读取 EXIF。服务端的 goexif 不解析 HEIC，
 * 因此这些字段会随上传一起发给后端做补充。
 */
export async function extractHeicExif(file: File): Promise<Record<string, unknown>> {
  const { parse } = await import("exifr");
  let data: ExifrData | undefined;
  try {
    data = (await parse(file, {
      tiff: true,
      exif: true,
      gps: true,
      translateKeys: true,
      translateValues: true,
      reviveValues: true,
    })) as ExifrData | undefined;
  } catch {
    return {};
  }
  if (!data) return {};

  const out: Record<string, unknown> = {};
  const camera = [text(data.Make), text(data.Model)].filter(Boolean).join(" ");
  if (camera) out.camera = camera;
  // 品牌随 EXIF 一起补充给后端：Make / Model 命中内置品牌时写入 cameraBrand（
  // 服务端 goexif 解析不了 HEIC，这是该格式品牌识别的唯一入口；
  // 未命中时后端 upload 路径还会用文件名兕底一次）。
  const brand = inferCameraBrand({ make: text(data.Make), model: text(data.Model), filename: file.name });
  if (brand) out.cameraBrand = brand;
  const lens = text(data.LensModel);
  if (lens) out.lens = lens;
  const software = text(data.Software);
  if (software) out.software = software;

  const date =
    dateText(data.DateTimeOriginal) || dateText(data.CreateDate) || dateText(data.ModifyDate);
  if (date) out.dateTaken = date;

  const iso = numeric(data.ISO);
  if (iso !== undefined) out.iso = String(Math.round(iso));

  const aperture = numeric(data.FNumber);
  if (aperture !== undefined) out.aperture = `f/${trimNumber(aperture)}`;

  const shutter = shutterText(data.ExposureTime);
  if (shutter) out.shutter = shutter;

  const focal = numeric(data.FocalLength);
  if (focal !== undefined) out.focalLength = `${trimNumber(focal)}mm`;

  const lat = numeric(data.latitude);
  const lng = numeric(data.longitude);
  if (lat !== undefined && lng !== undefined && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    out.gpsLat = lat;
    out.gpsLng = lng;
  }

  return out;
}

import { API_BASE, ApiError, getToken } from "@/api/client";
import { getStoredLocale, translate } from "@/i18n/LocaleContext";

export interface UploadedMedia {
  kind: "image" | "video";
  url: string;
  thumbUrl?: string;
  originalUrl: string;
  liveVideoUrl?: string;
  width: number;
  height: number;
  durationSec: number;
  filter: string;
  exif: Record<string, unknown>;
  sizeBytes: number;
}

export interface UploadOptions {
  kind: "image" | "video";
  filter?: string;
  original?: File | null;
  /** 实况照片的动态片段 */
  liveVideo?: File | null;
  /** 前端从 HEIC 中解析出的 EXIF，服务端无法直接读取 HEIC 时作为补充 */
  exif?: Record<string, unknown> | null;
  durationSec?: number;
  onProgress?: (percent: number) => void;
}

/**
 * 上传媒体。图片会同时上传原图（服务端从中提取 EXIF 元数据）
 * 与套用滤镜后的成品图。
 *
 * 这里用 XHR 而不是 fetch，因为需要上传进度回调。
 */
export function uploadMedia(file: File, opts: UploadOptions): Promise<UploadedMedia> {
  const form = new FormData();
  form.set("file", file);
  form.set("kind", opts.kind);
  if (opts.filter) form.set("filter", opts.filter);
  if (opts.original) form.set("original", opts.original);
  if (opts.liveVideo) form.set("liveVideo", opts.liveVideo);
  if (opts.exif && Object.keys(opts.exif).length > 0) form.set("exif", JSON.stringify(opts.exif));
  if (opts.durationSec) form.set("durationSec", String(opts.durationSec));

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/uploads`);
    const token = getToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && opts.onProgress) {
        opts.onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () => {
      let data: unknown = null;
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve((data as { media: UploadedMedia }).media);
      } else {
        const err = (data as { error?: { message?: string; code?: string } } | null)?.error;
        reject(
          new ApiError(
            err?.message || translate(getStoredLocale(), "shell.upload.failed"),
            xhr.status,
            err?.code,
          ),
        );
      }
    };
    xhr.onerror = () =>
      reject(new ApiError(translate(getStoredLocale(), "shell.upload.networkError"), 0));
    xhr.send(form);
  });
}

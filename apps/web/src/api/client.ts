/**
 * HTTP 基础设施：统一拼接 /api 基地址、附带 JWT、解析错误。
 * 各业务模块只依赖这里，不直接调用 fetch。
 */
import { getStoredLocale, translate } from "@/i18n/LocaleContext";

export const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "/api";

const TOKEN_KEY = "photrail.token";
/** 旧品牌名「行迹 Trailog」时期的存储键：读取时兼容并迁移到新键 */
const LEGACY_TOKEN_KEY = "trailog.token";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = "error") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function getToken(): string | null {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) return token;
    const legacy = localStorage.getItem(LEGACY_TOKEN_KEY);
    if (legacy) {
      localStorage.setItem(TOKEN_KEY, legacy);
      localStorage.removeItem(LEGACY_TOKEN_KEY);
      return legacy;
    }
  } catch {
    // 隐私模式下 localStorage 不可用时忽略
  }
  return null;
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    // 隐私模式下 localStorage 不可用时忽略
  }
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;

  if (!res.ok) {
    const err = (data as { error?: { message?: string; code?: string } } | null)?.error;
    throw new ApiError(
      err?.message || translate(getStoredLocale(), "shell.api.requestFailed", { status: res.status }),
      res.status,
      err?.code,
    );
  }
  return data as T;
}

/** 把查询参数拼成 query string，自动忽略空值。 */
export function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}

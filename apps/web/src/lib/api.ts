import type {
  ChatMessage,
  CitySummary,
  Comment,
  Conversation,
  Guide,
  GuideRequest,
  Me,
  Page,
  POI,
  Post,
  PublicUser,
  RoutePlan,
  RouteRequest,
  UserCounts,
  WatermarkTemplate,
} from "@trailog/shared";

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") || "/api";
const TOKEN_KEY = "trailog.token";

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
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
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
    throw new ApiError(err?.message || `请求失败（${res.status}）`, res.status, err?.code);
  }
  return data as T;
}

function qs(params: Record<string, string | number | boolean | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const s = search.toString();
  return s ? `?${s}` : "";
}

/* ------------------------------ auth ------------------------------ */

export interface AuthResult {
  token: string;
  user: Me;
}

export function login(payload: { email: string; password: string }) {
  return request<AuthResult>("/auth/login", { method: "POST", body: JSON.stringify(payload) });
}

export function register(payload: {
  email: string;
  username: string;
  password: string;
  displayName?: string;
}) {
  return request<AuthResult>("/auth/register", { method: "POST", body: JSON.stringify(payload) });
}

export function fetchMe() {
  return request<{ user: Me }>("/auth/me");
}

export interface ProfilePatch {
  displayName?: string;
  bio?: string;
  homeCity?: string;
  avatarUrl?: string;
  watermarkTemplate?: string;
  watermarkEnabled?: boolean;
  followListsPublic?: boolean;
}

export function updateProfile(patch: ProfilePatch) {
  return request<{ user: Me }>("/users/me", { method: "PATCH", body: JSON.stringify(patch) });
}

export function fetchUser(username: string) {
  return request<{ user: PublicUser }>(`/users/${encodeURIComponent(username)}`);
}

export function toggleFollow(username: string) {
  return request<{ following: boolean; counts: UserCounts }>(
    `/users/${encodeURIComponent(username)}/follow`,
    { method: "POST" },
  );
}

export function fetchFollowers(username: string) {
  return request<{ items: PublicUser[] }>(`/users/${encodeURIComponent(username)}/followers`);
}

export function fetchFollowing(username: string) {
  return request<{ items: PublicUser[] }>(`/users/${encodeURIComponent(username)}/following`);
}

export function fetchMyStats() {
  return request<{ counts: UserCounts; cities: string[] }>("/me/stats");
}

/* ------------------------------ posts ------------------------------ */

export interface PostQuery {
  type?: string;
  city?: string;
  poiId?: string;
  username?: string;
  q?: string;
  cursor?: string | null;
  feed?: "following" | "saved";
  limit?: number;
}

export function fetchPosts(params: PostQuery = {}) {
  return request<Page<Post>>(`/posts${qs(params as Record<string, string | number | undefined | null>)}`);
}

export function fetchPost(id: string) {
  return request<{ post: Post }>(`/posts/${id}`);
}

export interface MediaInput {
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
}

export interface CreatePostInput {
  type: "photo" | "video" | "text";
  title: string;
  content: string;
  city: string;
  locationName: string;
  lat?: number | null;
  lng?: number | null;
  poiId?: string;
  metadata?: Record<string, unknown>;
  tags?: string[];
  visibility?: "public" | "private";
  media?: MediaInput[];
}

export function createPost(payload: CreatePostInput) {
  return request<{ post: Post }>("/posts", { method: "POST", body: JSON.stringify(payload) });
}

export interface UpdatePostInput {
  title: string;
  content: string;
  city: string;
  locationName: string;
  tags: string[];
  visibility: "public" | "private";
}

export function updatePost(id: string, payload: UpdatePostInput) {
  return request<{ post: Post }>(`/posts/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
}

export function deletePost(id: string) {
  return request<{ deleted: boolean }>(`/posts/${id}`, { method: "DELETE" });
}

export function toggleLike(id: string) {
  return request<{ liked: boolean; likeCount: number }>(`/posts/${id}/like`, { method: "POST" });
}

export function toggleSave(id: string) {
  return request<{ saved: boolean; saveCount: number }>(`/posts/${id}/save`, { method: "POST" });
}

export function fetchComments(id: string) {
  return request<{ items: Comment[] }>(`/posts/${id}/comments`);
}

export function addComment(id: string, content: string, parentId?: string) {
  return request<{ comment: Comment }>(`/posts/${id}/comments`, {
    method: "POST",
    body: JSON.stringify({ content, parentId: parentId || undefined }),
  });
}

/* ------------------------------ chat ------------------------------ */

export interface SendMessageInput {
  kind: "text" | "post" | "image" | "sticker";
  body?: string;
  postId?: string;
  imageUrl?: string;
  /** kind === "sticker" 时的贴纸 ID */
  stickerId?: string;
  /** 引用回复的消息 ID */
  replyToId?: string;
  width?: number;
  height?: number;
}

export function fetchConversations() {
  return request<{ items: Conversation[] }>("/conversations");
}

export function openConversation(username: string) {
  return request<{ conversation: Conversation }>("/conversations", {
    method: "POST",
    body: JSON.stringify({ username }),
  });
}

export function fetchMessages(
  conversationId: string,
  params: { before?: string | null; limit?: number } = {},
) {
  return request<{ items: ChatMessage[]; nextCursor: string | null }>(
    `/conversations/${conversationId}/messages${qs(
      params as Record<string, string | number | undefined | null>,
    )}`,
  );
}

export function sendMessage(conversationId: string, payload: SendMessageInput) {
  return request<{ message: ChatMessage }>(`/conversations/${conversationId}/messages`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteMessage(conversationId: string, messageId: string) {
  return request<{ deleted: boolean }>(
    `/conversations/${conversationId}/messages/${messageId}`,
    { method: "DELETE" },
  );
}

export function deleteConversation(conversationId: string) {
  return request<{ deleted: boolean }>(`/conversations/${conversationId}`, {
    method: "DELETE",
  });
}

export function markConversationRead(conversationId: string) {
  return request<{ readAt: string }>(`/conversations/${conversationId}/read`, { method: "POST" });
}

export function fetchUnreadMessages() {
  return request<{ count: number }>("/messages/unread");
}

export function searchChatUsers(q: string) {
  return request<{ items: PublicUser[] }>(`/messages/users${qs({ q })}`);
}

/** 把 /api 基地址换算成 WebSocket 地址（开发环境走 Vite 代理）。 */
export function chatSocketUrl(): string {
  const token = getToken();
  if (!token) return "";
  const url = new URL(`${API_BASE}/ws`, window.location.origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("token", token);
  return url.toString();
}

/* ------------------------------ uploads ------------------------------ */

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
      if (e.lengthComputable && opts.onProgress) opts.onProgress(Math.round((e.loaded / e.total) * 100));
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
        reject(new ApiError(err?.message || "上传失败", xhr.status, err?.code));
      }
    };
    xhr.onerror = () => reject(new ApiError("网络错误，上传失败", 0));
    xhr.send(form);
  });
}

/* ------------------------------ places ------------------------------ */

export function fetchCities() {
  return request<{ items: CitySummary[] }>("/cities");
}

export function fetchPOIs(params: { city?: string; category?: string; q?: string; limit?: number } = {}) {
  return request<{ items: POI[] }>(`/pois${qs(params)}`);
}

export function fetchPOI(id: string) {
  return request<{ poi: POI }>(`/pois/${id}`);
}

export function searchAll(q: string) {
  return request<{ posts: Post[]; pois: POI[] }>(`/search${qs({ q })}`);
}

/* ------------------------------ AI ------------------------------ */

export function generateGuide(payload: GuideRequest) {
  return request<{ guide: Guide; cached: boolean }>("/ai/guide", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function saveGuide(payload: {
  title: string;
  city: string;
  days: number;
  budget: number;
  interests: string[];
  content: Guide["content"];
  generatedBy: string;
  visibility?: "public" | "private";
}) {
  return request<{ guide: Guide; post: Post }>("/guides", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchGuides(params: { username?: string; city?: string; limit?: number } = {}) {
  return request<{ items: Guide[] }>(`/guides${qs(params)}`);
}

export function fetchGuide(id: string) {
  return request<{ guide: Guide }>(`/guides/${id}`);
}

export function planRoute(payload: RouteRequest) {
  return request<{ route: RoutePlan }>("/ai/route", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function saveRoute(payload: RoutePlan & { visibility?: "public" | "private" }) {
  return request<{ route: RoutePlan; post: Post }>("/routes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchRoutes(params: { username?: string; limit?: number } = {}) {
  return request<{ items: RoutePlan[] }>(`/routes${qs(params)}`);
}

export function fetchRoute(id: string) {
  return request<{ route: RoutePlan }>(`/routes/${id}`);
}

/* ------------------------------ misc ------------------------------ */

export function fetchWatermarks() {
  return request<{ items: WatermarkTemplate[] }>("/watermarks");
}

export function health() {
  return request<Record<string, unknown>>("/health");
}

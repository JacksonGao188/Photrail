import type { Comment, Page, Post } from "@photrail/shared";
import { qs, request } from "@/api/client";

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
  return request<Page<Post>>(
    `/posts${qs(params as Record<string, string | number | undefined | null>)}`,
  );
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
  return request<{ post: Post }>(`/posts/${id}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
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

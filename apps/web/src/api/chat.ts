import type { ChatMessage, Conversation, PublicUser } from "@photrail/shared";
import { API_BASE, getToken, qs, request } from "@/api/client";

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

import type {
  AIAssistantConversation,
  AIAssistantMessage,
  AIAssistantSettings,
  AIAssistantSharedConversation,
  AIAssistantTask,
} from "@photrail/shared";
import { request } from "@/api/client";

/** POST /ai/assistant/chat 现在只入队，立即返回任务与会话。 */
export interface AIAssistantChatResult {
  conversation: AIAssistantConversation;
  task: AIAssistantTask;
  provider: string;
}

export function fetchAIAssistantSettings() {
  return request<{ settings: AIAssistantSettings }>("/ai/assistant/settings");
}

export function saveAIAssistantSettings(payload: {
  provider: string;
  baseUrl: string;
  model: string;
  /** 留空表示沿用已保存的 Key */
  apiKey: string;
}) {
  return request<{ settings: AIAssistantSettings }>("/ai/assistant/settings", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export interface AIAssistantTestResult {
  ok: boolean;
  model?: string;
  latencyMs?: number;
}

/** 用表单里的配置发一次最小请求，验证 Key / Base URL / 模型名是否可用。 */
export function testAIAssistantSettings(payload: {
  provider: string;
  baseUrl: string;
  model: string;
  /** 留空表示沿用已保存的 Key */
  apiKey: string;
}) {
  return request<AIAssistantTestResult>("/ai/assistant/settings/test", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteAIAssistantSettings() {
  return request<{ deleted: boolean }>("/ai/assistant/settings", { method: "DELETE" });
}

export function fetchAIAssistantConversations() {
  return request<{ items: AIAssistantConversation[]; provider: string }>(
    "/ai/assistant/conversations",
  );
}

/** 新建一个独立的会话；用户可以同时进行多个会话。 */
export function createAIAssistantConversation() {
  return request<{ conversation: AIAssistantConversation }>("/ai/assistant/conversations", {
    method: "POST",
  });
}

/** 当前用户所有排队中/执行中的任务，用于刷新后恢复「处理中」状态。 */
export function fetchAIAssistantTasks() {
  return request<{ items: AIAssistantTask[] }>("/ai/assistant/tasks");
}

/** 核对单个任务状态。任务结束后 Redis 键删除，接口返回 404。 */
export function fetchAIAssistantTask(taskId: string) {
  return request<{ task: AIAssistantTask }>(`/ai/assistant/tasks/${taskId}`);
}

export function fetchAIAssistantMessages(conversationId: string) {
  return request<{ items: AIAssistantMessage[]; conversation: AIAssistantConversation }>(
    `/ai/assistant/conversations/${conversationId}/messages`,
  );
}

export function sendAIAssistantMessage(payload: { conversationId?: string; message: string }) {
  return request<AIAssistantChatResult>("/ai/assistant/chat", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function deleteAIAssistantConversation(conversationId: string) {
  return request<{ deleted: boolean }>(`/ai/assistant/conversations/${conversationId}`, {
    method: "DELETE",
  });
}

/** 重命名或置顶会话；只传需要修改的字段。 */
export function updateAIAssistantConversation(
  conversationId: string,
  patch: { title?: string; pinned?: boolean },
) {
  return request<{ conversation: AIAssistantConversation }>(
    `/ai/assistant/conversations/${conversationId}`,
    { method: "PATCH", body: JSON.stringify(patch) },
  );
}

/** 开启只读分享。重复调用返回同一个链接。 */
export function shareAIAssistantConversation(conversationId: string) {
  return request<{ token: string; path: string }>(
    `/ai/assistant/conversations/${conversationId}/share`,
    { method: "POST" },
  );
}

export function unshareAIAssistantConversation(conversationId: string) {
  return request<{ shared: boolean }>(`/ai/assistant/conversations/${conversationId}/share`, {
    method: "DELETE",
  });
}

/** 分享页（无需登录）：只要 token 有效就能只读查看。 */
export function fetchAIAssistantSharedConversation(token: string) {
  return request<AIAssistantSharedConversation>(
    `/ai/assistant/share/${encodeURIComponent(token)}`,
  );
}

import { useSyncExternalStore } from "react";
import type { AIAssistantMessage, AIAssistantTask } from "@photrail/shared";
import * as api from "@/api";
import { getStoredLocale, translate } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";
import { chatSocket } from "@/lib/chatSocket";

function tr(key: MessageKey, vars?: Record<string, string | number>): string {
  return translate(getStoredLocale(), key, vars);
}

/**
 * 任务完成由服务端通过 WebSocket 推送。这里只保留一个兜底超时：
 * 推送丢失且重连补查也没能收尾时，超时后主动确认一次，避免永远显示「处理中」。
 */
const TASK_TIMEOUT_MS = 10 * 60 * 1000;

export interface AssistantRuntime {
  messages: AIAssistantMessage[];
  /** 正在从服务端加载历史消息 */
  loading: boolean;
  /** 当前对话有一条任务在队列中或执行中 */
  pending: boolean;
  /** 服务端分配的会话 ID（与键一致，保留用于兼容） */
  conversationId?: string;
  /** 会话标题，用于完成提醒 */
  title?: string;
  error?: string;
  /** 最近一次状态变化时间，用于在多个进行中的对话里挑最新的一条 */
  updatedAt: number;
}

const EMPTY: AssistantRuntime = { messages: [], loading: false, pending: false, updatedAt: 0 };

/**
 * userId -> conversationId -> runtime。
 * 每个会话独立维护 pending，用户可以同时开多个会话并行等待任务。
 */
const runtimes = new Map<string, Map<string, AssistantRuntime>>();
const listeners = new Set<() => void>();

/** 已结束、等待通知的任务。按用户隔离，由右下角通知组件消费。 */
export interface AssistantCompletion {
  id: string;
  userId: string;
  conversationId: string;
  title: string;
  preview: string;
  ok: boolean;
  createdAt: number;
}

const completions: AssistantCompletion[] = [];
/** 每次加载/发送都递增，用于丢弃已经过期的历史加载结果 */
const tokens = new Map<string, number>();

interface ActiveTask {
  userId: string;
  taskId: string;
  conversationId: string;
  title: string;
  /** 兜底超时计时器（不是轮询） */
  timer: number;
  startedAt: number;
}

/** userId::conversationId -> 正在等待完成推送的队列任务 */
const activeTasks = new Map<string, ActiveTask>();

function keyOf(userId: string, conversationId: string) {
  return `${userId}::${conversationId}`;
}

function bucket(userId: string) {
  let map = runtimes.get(userId);
  if (!map) {
    map = new Map();
    runtimes.set(userId, map);
  }
  return map;
}

function read(userId: string, conversationId: string): AssistantRuntime {
  return bucket(userId).get(conversationId) ?? EMPTY;
}

function emit() {
  for (const listener of listeners) listener();
}

function write(userId: string, conversationId: string, next: AssistantRuntime) {
  bucket(userId).set(conversationId, { ...next, updatedAt: Date.now() });
  emit();
}

function update(
  userId: string,
  conversationId: string,
  fn: (prev: AssistantRuntime) => AssistantRuntime,
) {
  write(userId, conversationId, fn(read(userId, conversationId)));
}

function bump(userId: string, conversationId: string): number {
  const key = keyOf(userId, conversationId);
  const next = (tokens.get(key) ?? 0) + 1;
  tokens.set(key, next);
  return next;
}

function isFresh(userId: string, conversationId: string, token: number) {
  return tokens.get(keyOf(userId, conversationId)) === token;
}

export function subscribeAssistantRuntime(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAssistantRuntime(userId: string, conversationId: string): AssistantRuntime {
  return userId && conversationId ? read(userId, conversationId) : EMPTY;
}

/** 订阅某个用户、某段对话的运行状态；组件卸载后状态仍然保留在内存里。 */
export function useAssistantRuntime(userId: string, conversationId: string): AssistantRuntime {
  return useSyncExternalStore(
    subscribeAssistantRuntime,
    () => getAssistantRuntime(userId, conversationId),
    () => EMPTY,
  );
}

function excerpt(text: string, max = 70): string {
  const single = text.replace(/\s+/g, " ").trim();
  const runes = Array.from(single);
  return runes.length > max ? `${runes.slice(0, max).join("")}…` : single;
}

function pushCompletion(
  userId: string,
  conversationId: string,
  title: string,
  preview: string,
  ok: boolean,
) {
  completions.push({
    id: `done-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userId,
    conversationId,
    title: title || tr("assistant.header.newChat"),
    preview: excerpt(preview),
    ok,
    createdAt: Date.now(),
  });
  // 兜底：极端情况下没人消费也不会无限增长。
  if (completions.length > 40) completions.splice(0, completions.length - 40);
  emit();
}

export function getAssistantCompletions(userId: string): AssistantCompletion[] {
  if (!userId) return [];
  return completions.filter((item) => item.userId === userId);
}

export function consumeAssistantCompletion(id: string) {
  const index = completions.findIndex((item) => item.id === id);
  if (index < 0) return;
  completions.splice(index, 1);
  emit();
}

function removeAssistantCompletions(userId: string, conversationId: string) {
  let changed = false;
  for (let i = completions.length - 1; i >= 0; i -= 1) {
    const item = completions[i];
    if (item.userId === userId && item.conversationId === conversationId) {
      completions.splice(i, 1);
      changed = true;
    }
  }
  if (changed) emit();
}

/**
 * 加载某段对话的历史。请求进行中时不覆盖内存状态，避免把乐观消息冲掉；
 * 组件切换回来时会重新拉取服务端最新记录。
 */
export async function loadAssistantMessages(userId: string, conversationId: string) {
  if (!userId || !conversationId) return;
  if (read(userId, conversationId).pending) return;

  const token = bump(userId, conversationId);
  update(userId, conversationId, (prev) => ({ ...prev, loading: true }));
  try {
    const res = await api.fetchAIAssistantMessages(conversationId);
    if (!isFresh(userId, conversationId, token)) return;
    update(userId, conversationId, (prev) => {
      // 加载期间可能又有人发了新消息（pending 被置位），保留本地乐观消息。
      const local = prev.pending
        ? prev.messages.filter((message) => message.id.startsWith("local-"))
        : [];
      const ids = new Set(res.items.map((message) => message.id));
      return {
        ...prev,
        loading: false,
        messages: [...res.items, ...local.filter((message) => !ids.has(message.id))],
        conversationId: res.conversation.id,
        title: res.conversation.title,
        error: undefined,
      };
    });
  } catch (err) {
    if (isFresh(userId, conversationId, token)) {
      update(userId, conversationId, (prev) => ({ ...prev, loading: false }));
    }
    throw err;
  }
}

function stopTaskTimer(userId: string, conversationId: string, taskId?: string) {
  const key = keyOf(userId, conversationId);
  const active = activeTasks.get(key);
  if (!active) return;
  if (taskId && active.taskId !== taskId) return;
  window.clearTimeout(active.timer);
  activeTasks.delete(key);
}

/** 任务完成推送到达：匹配本地进行中的任务后拉取最终消息。 */
function handleAssistantDone(event: { userId: string; conversationId: string; taskId: string }) {
  const active = activeTasks.get(keyOf(event.userId, event.conversationId));
  if (active && active.taskId !== event.taskId) return; // 迟到的旧事件
  if (!active && !read(event.userId, event.conversationId).pending) return;
  const title = active?.title ?? read(event.userId, event.conversationId).title ?? "";
  void finishAssistantTask(event.userId, event.conversationId, event.taskId, title);
}

let socketBound = false;

/** 完成事件由服务端经 Redis Pub/Sub 广播到各个 pod，再由本机 WS 推送。 */
function bindAssistantSocket() {
  if (socketBound) return;
  socketBound = true;
  chatSocket.subscribe((event) => {
    if (event.type === "assistant_done") handleAssistantDone(event);
  });
  // 断线期间可能错过完成推送：重连后核对一次进行中的任务。
  chatSocket.subscribeStatus((status) => {
    if (status === "open") void verifyActiveTasks();
  });
}

async function verifyActiveTasks() {
  await Promise.all(
    [...activeTasks.values()].map((active) =>
      verifyAssistantTask(active.userId, keyOf(active.userId, active.conversationId), active),
    ),
  );
}

/**
 * 核对任务状态：只有任务已结束（状态键被删除 → 404）才收尾。
 * 这不是轮询——发送、重连、兜底超时各调用一次。
 */
async function verifyAssistantTask(
  userId: string,
  key: string,
  active: ActiveTask,
  timedOut = false,
) {
  try {
    await api.fetchAIAssistantTask(active.taskId);
    if (!timedOut || activeTasks.get(key) !== active) return;
    activeTasks.delete(key);
    update(userId, active.conversationId, (prev) => ({
      ...prev,
      pending: false,
      loading: false,
      error: tr("assistant.task.statusUnknown"),
    }));
    pushCompletion(
      userId,
      active.conversationId,
      active.title,
      tr("assistant.task.statusUnknownShort"),
      false,
    );
  } catch (err) {
    if (activeTasks.get(key) !== active) return;
    if (err instanceof api.ApiError) {
      if (err.status === 404) {
        await finishAssistantTask(userId, active.conversationId, active.taskId, active.title);
        return;
      }
      if (err.status === 401 || err.status === 403) {
        stopTaskTimer(userId, active.conversationId, active.taskId);
        update(userId, active.conversationId, (prev) => ({
          ...prev,
          pending: false,
          loading: false,
          error: tr("assistant.task.sessionExpired"),
        }));
        return;
      }
    }
    // 网络抖动或服务端 5xx：保持 pending，等 WS 推送或兜底超时。
  }
}

/**
 * 记录一条排队中的任务并等待 WS 完成推送。
 * 真正的模型调用在服务端队列里执行，写库完成后广播 assistant_done。
 */
export function startAssistantTask(
  userId: string,
  conversationId: string,
  taskId: string,
  title: string,
) {
  const key = keyOf(userId, conversationId);
  const existing = activeTasks.get(key);
  if (existing?.taskId === taskId) return;
  if (existing) window.clearTimeout(existing.timer);

  bindAssistantSocket();
  chatSocket.connect();

  const active: ActiveTask = {
    userId,
    taskId,
    conversationId,
    title,
    timer: 0,
    startedAt: Date.now(),
  };
  activeTasks.set(key, active);

  update(userId, conversationId, (prev) => ({
    ...prev,
    pending: true,
    loading: false,
    error: undefined,
    title: prev.title || title,
  }));

  // 极小概率下任务在事件到达前就已完成（事件无处匹配），
  // 这里立刻核对一次，避免只能干等兜底超时。
  void verifyAssistantTask(userId, key, active);

  // 兜底：推送丢失时不做轮询，只在超时后确认一次。
  active.timer = window.setTimeout(() => {
    if (activeTasks.get(key) !== active) return;
    void verifyAssistantTask(userId, key, active, true);
  }, TASK_TIMEOUT_MS);
}

/** 防止 WS 推送与补查同时到达时重复收尾、重复弹通知。 */
const finishingTasks = new Set<string>();

async function finishAssistantTask(
  userId: string,
  conversationId: string,
  taskId: string,
  title: string,
) {
  const finishKey = keyOf(userId, taskId);
  if (finishingTasks.has(finishKey)) return;
  finishingTasks.add(finishKey);

  try {
    stopTaskTimer(userId, conversationId, taskId);
    if (!runtimes.get(userId)?.has(conversationId)) return;

    const token = bump(userId, conversationId);
    try {
      const res = await api.fetchAIAssistantMessages(conversationId);
      if (!isFresh(userId, conversationId, token)) return;
      const last = res.items[res.items.length - 1];
      const ok = last?.role === "assistant" && !last.metadata?.error;
      update(userId, conversationId, (prev) => ({
        ...prev,
        pending: false,
        loading: false,
        messages: res.items,
        conversationId: res.conversation.id,
        title: res.conversation.title,
        error: undefined,
      }));
      pushCompletion(
        userId,
        conversationId,
        res.conversation.title || title,
        last?.content || tr("assistant.task.completed"),
        ok,
      );
    } catch {
      const message = tr("assistant.task.completedLoadFailed");
      update(userId, conversationId, (prev) => ({
        ...prev,
        pending: false,
        loading: false,
        error: message,
      }));
      pushCompletion(userId, conversationId, title, message, false);
    }
  } finally {
    finishingTasks.delete(finishKey);
  }
}

/** 确保刷新页面后，排队中的用户消息仍然显示在对话里。 */
function ensurePendingMessage(userId: string, task: AIAssistantTask) {
  const runtime = read(userId, task.conversationId);
  const exists = runtime.messages.some(
    (message) =>
      message.role === "user" &&
      message.content === task.message &&
      (message.id.startsWith("local-") || message.id === `local-task-${task.id}`),
  );
  if (exists) return;

  update(userId, task.conversationId, (prev) => ({
    ...prev,
    messages: [
      ...prev.messages,
      {
        id: `local-task-${task.id}`,
        conversationId: task.conversationId,
        role: "user",
        content: task.message,
        createdAt: task.createdAt,
      },
    ],
  }));
}

let resumeInFlight: Promise<void> | null = null;

/**
 * 恢复当前用户所有未完成任务。页面刷新、切换菜单后调用，
 * 让「处理中」状态和完成提醒在离开页面后也能持续。
 */
export function resumeAssistantTasks(userId: string): Promise<void> {
  if (!userId) return Promise.resolve();
  // 任务完成后由 WS 推送，先确保订阅与连接就绪。
  bindAssistantSocket();
  chatSocket.connect();
  if (resumeInFlight) return resumeInFlight;

  resumeInFlight = (async () => {
    try {
      const res = await api.fetchAIAssistantTasks();
      for (const task of res.items) {
        ensurePendingMessage(userId, task);
        const runtime = read(userId, task.conversationId);
        startAssistantTask(
          userId,
          task.conversationId,
          task.id,
          runtime.title || excerpt(task.message, 18),
        );
      }
    } catch {
      // 队列接口不可用时（例如 Redis 未启动）静默降级，发送时会给出明确错误。
    } finally {
      resumeInFlight = null;
    }
  })();

  return resumeInFlight;
}

/**
 * 在指定会话中发送消息。只负责入队，结果由服务端 WS 推送写回运行时。
 */
export async function sendAssistantMessage(
  userId: string,
  conversationId: string,
  text: string,
): Promise<AIAssistantTask> {
  if (!userId) throw new Error(tr("assistant.error.loginRequired"));
  if (!conversationId) throw new Error(tr("assistant.error.conversationMissing"));
  if (read(userId, conversationId).pending) {
    throw new Error(tr("assistant.error.conversationBusy"));
  }

  // 让尚未返回的历史加载结果失效，避免它覆盖这次发送的新消息。
  bump(userId, conversationId);

  const optimistic: AIAssistantMessage = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    conversationId,
    role: "user",
    content: text,
    createdAt: new Date().toISOString(),
  };

  update(userId, conversationId, (prev) => ({
    ...prev,
    messages: [...prev.messages, optimistic],
    pending: true,
    loading: false,
    error: undefined,
  }));

  try {
    const res = await api.sendAIAssistantMessage({ conversationId, message: text });
    update(userId, conversationId, (prev) => ({
      ...prev,
      pending: true,
      loading: false,
      conversationId: res.conversation.id,
      title: res.conversation.title,
      error: undefined,
    }));
    startAssistantTask(userId, conversationId, res.task.id, res.conversation.title);
    return res.task;
  } catch (err) {
    const message = err instanceof Error ? err.message : tr("assistant.error.requestFailed");
    update(userId, conversationId, (prev) => ({
      ...prev,
      pending: false,
      error: message,
      // 入队失败说明服务端没有收到这条消息，撤回乐观气泡，只保留错误提示。
      messages: [
        ...prev.messages.filter((item) => item.id !== optimistic.id),
        {
          id: `local-error-${Date.now()}`,
          conversationId,
          role: "assistant",
          content: tr("assistant.error.requestIncomplete", { message }),
          createdAt: new Date().toISOString(),
        },
      ],
    }));
    throw err;
  }
}

/**
 * 找到当前用户最近一段「任务进行中」的会话。
 * 用户从别的菜单回到 AI 助手首页时，页面据此自动回到那段对话。
 */
export function findPendingConversation(userId: string): string | undefined {
  if (!userId) return undefined;
  const map = runtimes.get(userId);
  if (!map) return undefined;
  let bestKey: string | undefined;
  let bestAt = -1;
  for (const [key, runtime] of map) {
    if (!runtime.pending) continue;
    if (runtime.updatedAt > bestAt) {
      bestAt = runtime.updatedAt;
      bestKey = key;
    }
  }
  return bestKey;
}

/** 删除会话后同时清掉本地运行状态、进行中任务与未展示的通知。 */
export function clearAssistantRuntime(userId: string, conversationId: string) {
  if (!userId || !conversationId) return;
  stopTaskTimer(userId, conversationId);
  removeAssistantCompletions(userId, conversationId);

  const map = runtimes.get(userId);
  if (!map || !map.delete(conversationId)) {
    emit();
    return;
  }
  bump(userId, conversationId);
  emit();
}

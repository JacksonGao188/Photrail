import type { ChatMessage, Conversation } from "@photrail/shared";
import { chatSocketUrl, getToken } from "@/api";

export type ChatEvent =
  | { type: "ready"; userIds: string[] }
  | { type: "message"; conversationId: string; message: ChatMessage }
  | { type: "message_deleted"; conversationId: string; messageId: string }
  | { type: "conversation_deleted"; conversationId: string; userId?: string }
  | { type: "typing"; conversationId: string; userId: string; username: string }
  | { type: "read"; conversationId: string; userId: string; readAt: string }
  | { type: "conversation"; conversationId: string; conversation?: Conversation }
  | { type: "presence"; userId: string; online: boolean }
  | { type: "assistant_done"; userId: string; conversationId: string; taskId: string }
  | { type: "pong" };

export type ChatStatus = "idle" | "connecting" | "open" | "closed";

type EventListener = (event: ChatEvent) => void;
type OnlineListener = (ids: Set<string>) => void;
type StatusListener = (status: ChatStatus) => void;

/**
 * 全局唯一的聊天 WebSocket 客户端。
 * HTTP 负责发消息和拉历史，这里只处理实时推送、在线状态与输入提示。
 */
class ChatSocketClient {
  private socket: WebSocket | null = null;
  private listeners = new Set<EventListener>();
  private onlineListeners = new Set<OnlineListener>();
  private statusListeners = new Set<StatusListener>();
  private online = new Set<string>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private attempts = 0;
  private manualClose = false;
  private lastTyping = 0;
  private status: ChatStatus = "idle";

  connect() {
    if (typeof WebSocket === "undefined" || !getToken()) return;
    if (
      this.socket &&
      (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    const url = chatSocketUrl();
    if (!url) return;

    this.manualClose = false;
    this.setStatus("connecting");
    const socket = new WebSocket(url);
    this.socket = socket;

    socket.onopen = () => {
      this.attempts = 0;
      this.setStatus("open");
      this.startPing();
    };

    socket.onmessage = (raw) => {
      let event: ChatEvent;
      try {
        event = JSON.parse(String(raw.data)) as ChatEvent;
      } catch {
        return;
      }
      this.handle(event);
    };

    socket.onclose = () => {
      this.stopPing();
      if (this.socket === socket) this.socket = null;
      this.setStatus("closed");
      if (!this.manualClose) this.scheduleReconnect();
    };

    socket.onerror = () => {
      try {
        socket.close();
      } catch {
        /* ignore */
      }
    };
  }

  disconnect() {
    this.manualClose = true;
    this.stopPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.attempts = 0;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      try {
        socket.close();
      } catch {
        /* ignore */
      }
    }
    this.online.clear();
    this.notifyOnline();
    this.setStatus("idle");
  }

  subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  subscribeOnline(listener: OnlineListener): () => void {
    this.onlineListeners.add(listener);
    return () => this.onlineListeners.delete(listener);
  }

  subscribeStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  onlineUsers(): Set<string> {
    return new Set(this.online);
  }

  isOnline(userId: string): boolean {
    return this.online.has(userId);
  }

  /** 输入状态节流，避免每个按键都发一次。 */
  sendTyping(conversationId: string) {
    const now = Date.now();
    if (now - this.lastTyping < 1200) return;
    this.lastTyping = now;
    this.send({ type: "typing", conversationId });
  }

  private send(payload: unknown) {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(payload));
    }
  }

  private handle(event: ChatEvent) {
    switch (event.type) {
      case "ready":
        this.online = new Set(event.userIds ?? []);
        this.notifyOnline();
        return;
      case "presence":
        if (event.online) this.online.add(event.userId);
        else this.online.delete(event.userId);
        this.notifyOnline();
        return;
      case "pong":
        return;
      default:
        for (const listener of this.listeners) listener(event);
    }
  }

  private notifyOnline() {
    const snapshot = new Set(this.online);
    for (const listener of this.onlineListeners) listener(snapshot);
  }

  private setStatus(status: ChatStatus) {
    if (this.status === status) return;
    this.status = status;
    for (const listener of this.statusListeners) listener(status);
  }

  private startPing() {
    this.stopPing();
    this.pingTimer = setInterval(() => this.send({ type: "ping" }), 25_000);
  }

  private stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    const delay = Math.min(1000 * 2 ** this.attempts, 15_000);
    this.attempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }
}

export const chatSocket = new ChatSocketClient();

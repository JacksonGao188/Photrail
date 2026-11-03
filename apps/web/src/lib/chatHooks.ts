import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/auth/AuthContext";
import * as api from "@/lib/api";
import { chatSocket } from "@/lib/chatSocket";
import type { ChatEvent } from "@/lib/chatSocket";

/** 订阅实时聊天事件；组件卸载时自动取消。 */
export function useChatEvents(handler: (event: ChatEvent) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  const queryClient = useQueryClient();
  useEffect(() => {
    const off = chatSocket.subscribe((event) => ref.current(event));
    chatSocket.connect();
    // 断线重连成功后，补齐断线期间错过的消息和会话。
    let first = true;
    const offStatus = chatSocket.subscribeStatus((status) => {
      if (first) {
        first = false;
        return;
      }
      if (status === "open") void queryClient.invalidateQueries({ queryKey: ["chat"] });
    });
    return () => {
      off();
      offStatus();
    };
  }, [queryClient]);
}

/** 当前在线用户 ID 集合（用于头像绿点）。 */
export function useOnlineUsers(): Set<string> {
  const [ids, setIds] = useState<Set<string>>(() => chatSocket.onlineUsers());
  useEffect(() => chatSocket.subscribeOnline(setIds), []);
  return ids;
}

/** 导航栏未读角标：轮询兜底 + WebSocket 事件触发即时刷新。 */
export function useUnreadCount(): number {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["chat", "unread"],
    queryFn: api.fetchUnreadMessages,
    enabled: Boolean(user),
    refetchInterval: 60_000,
  });

  useEffect(() => {
    if (user) chatSocket.connect();
    else chatSocket.disconnect();
  }, [user]);

  useChatEvents((event) => {
    if (
      event.type === "message" ||
      event.type === "message_deleted" ||
      event.type === "conversation_deleted" ||
      event.type === "read" ||
      event.type === "conversation"
    ) {
      void queryClient.invalidateQueries({ queryKey: ["chat", "unread"] });
      void queryClient.invalidateQueries({ queryKey: ["chat", "conversations"] });
    }
  });

  return query.data?.count ?? 0;
}

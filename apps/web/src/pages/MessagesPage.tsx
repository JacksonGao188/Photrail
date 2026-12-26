import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2, MessageCircle, Plus, Search, Trash2 } from "lucide-react";
import type { Conversation } from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { ChatThread } from "@/components/ChatThread";
import { NewChatDialog } from "@/components/NewChatDialog";
import { useConfirm } from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";
import { useChatEvents, useOnlineUsers } from "@/lib/chatHooks";
import { conversationName, conversationPreview } from "@/lib/chat";
import { useLocale } from "@/i18n/LocaleContext";
import { cn, timeAgo } from "@/lib/utils";
import * as api from "@/api";

export function MessagesPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const { t } = useLocale();
  const { conversationId = "" } = useParams();
  const navigate = useNavigate();
  const online = useOnlineUsers();
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [filter, setFilter] = useState("");

  const conversations = useQuery({
    queryKey: ["chat", "conversations"],
    queryFn: api.fetchConversations,
    enabled: Boolean(user),
  });

  useChatEvents((event) => {
    if (event.type === "conversation_deleted") {
      void conversations.refetch();
      if (event.conversationId === conversationId) {
        if (event.userId !== user?.id) toast(t("assistant.chat.deletedByPeerToast"), "info");
        navigate("/messages");
      }
      return;
    }
    if (
      event.type === "message" ||
      event.type === "message_deleted" ||
      event.type === "conversation" ||
      event.type === "read"
    ) {
      void conversations.refetch();
    }
  });

  async function removeConversation(conversation: Conversation) {
    const name = conversationName(conversation, user?.id);
    const ok = await confirm({
      title: t("assistant.chat.confirmDelete.title"),
      description: t("assistant.chat.confirmDelete.description", { name }),
      confirmText: t("assistant.chat.confirmDelete.confirm"),
      tone: "danger",
    });
    if (!ok) return;
    try {
      await api.deleteConversation(conversation.id);
      if (conversation.id === conversationId) navigate("/messages");
      await conversations.refetch();
      toast(t("assistant.chat.deletedToast"));
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.chat.deleteFailed"), "error");
    }
  }

  const list = conversations.data?.items ?? [];
  const selected = list.find((item) => item.id === conversationId) ?? null;

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return list;
    return list.filter((conversation) => {
      const name = conversationName(conversation, user?.id).toLowerCase();
      const username = conversation.otherUser?.username.toLowerCase() ?? "";
      return name.includes(q) || username.includes(q);
    });
  }, [list, filter, user?.id]);

  if (!user) {
    return (
      <div className="mx-auto flex max-w-lg flex-col items-center px-5 py-24 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full bg-mist text-ink-soft">
          <MessageCircle size={28} />
        </span>
        <h1 className="display mt-5 text-2xl font-medium">{t("assistant.chat.loginTitle")}</h1>
        <p className="mt-2 text-xs leading-relaxed text-stone">
          {t("assistant.chat.loginDescription")}
        </p>
        <Link to="/auth" className="btn-primary btn-sm mt-5">
          {t("nav.loginOrRegister")}
        </Link>
      </div>
    );
  }

  return (
    <div className="-mb-20 mx-auto flex h-[calc(100dvh-7rem)] w-full max-w-[975px] overflow-hidden bg-paper lg:mb-0 lg:h-dvh lg:border-x lg:border-line">
      <aside
        className={cn(
          "flex min-h-0 w-full flex-col border-line md:w-[360px] md:shrink-0 md:border-r",
          selected && "hidden md:flex",
        )}
      >
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <h1 className="display text-xl font-medium">{t("nav.messages")}</h1>
          <button
            type="button"
            onClick={() => setNewChatOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-full text-ink transition hover:bg-cream"
            aria-label={t("assistant.chat.newChatAria")}
          >
            <Plus size={21} />
          </button>
        </div>

        <div className="px-4 pb-3">
          <label className="flex items-center gap-2 rounded-lg bg-cream px-3">
            <Search size={14} className="shrink-0 text-stone" />
            <input
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder={t("assistant.chat.searchPlaceholder")}
              className="w-full bg-transparent py-2 text-[13px] outline-none placeholder:text-stone/70"
            />
          </label>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
          {conversations.isLoading ? (
            <div className="flex items-center justify-center py-12 text-stone">
              <Loader2 size={20} className="animate-spin" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-line text-stone">
                <MessageCircle size={24} strokeWidth={1.5} />
              </span>
              <p className="text-sm font-medium">
                {filter.trim() ? t("assistant.chat.noMatch") : t("assistant.chat.noMessages")}
              </p>
              <p className="text-xs leading-relaxed text-stone">
                {filter.trim() ? t("assistant.chat.noMatchHint") : t("assistant.chat.noMessagesHint")}
              </p>
              {!filter.trim() && (
                <button type="button" className="btn-primary btn-sm mt-1" onClick={() => setNewChatOpen(true)}>
                  {t("assistant.chat.startNewChat")}
                </button>
              )}
            </div>
          ) : (
            <ul className="space-y-0.5">
              {filtered.map((conversation) => {
                const name = conversationName(conversation, user.id);
                const preview = conversationPreview(conversation, user.id);
                const peer = conversation.otherUser;
                const active = conversation.id === conversationId;
                return (
                  <li key={conversation.id} className="group relative">
                    <Link
                      to={`/messages/${conversation.id}`}
                      className={cn(
                        "flex items-center gap-3 rounded-lg py-2.5 pl-3 pr-10 transition hover:bg-cream",
                        active && "bg-cream",
                      )}
                    >
                      <span className="relative shrink-0">
                        <Avatar name={name} src={peer?.avatarUrl} size="md" ring={false} />
                        {peer && online.has(peer.id) && (
                          <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-paper bg-emerald-500" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-[13px] font-semibold">{name}</span>
                          {conversation.lastMessage && (
                            <span className="ml-auto shrink-0 text-[10px] text-stone">
                              {timeAgo(conversation.lastMessage.createdAt)}
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5">
                          <span
                            className={cn(
                              "truncate text-[12px]",
                              conversation.unread > 0 ? "font-medium text-ink" : "text-stone",
                            )}
                          >
                            {preview}
                          </span>
                          {conversation.unread > 0 && (
                            <span className="ml-auto flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-ink px-1 text-[9px] font-bold text-paper">
                              {conversation.unread > 9 ? "9+" : conversation.unread}
                            </span>
                          )}
                        </span>
                      </span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => void removeConversation(conversation)}
                      className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-paper/90 text-stone shadow-sm transition hover:text-ink-soft focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                      aria-label={t("assistant.chat.deleteAria", { name })}
                      title={t("assistant.chat.deleteTitle")}
                    >
                      <Trash2 size={14} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      <section className={cn("flex min-h-0 min-w-0 flex-1 flex-col", !selected && "hidden md:flex")}>
        {selected ? (
          <ChatThread
            key={selected.id}
            conversation={selected}
            onBack={() => navigate("/messages")}
          />
        ) : (
          <div className="flex h-full w-full flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full border border-line text-stone">
              <MessageCircle size={28} strokeWidth={1.5} />
            </span>
            <p className="display text-lg font-medium">{t("assistant.chat.selectConversation")}</p>
            <p className="max-w-[260px] text-xs leading-relaxed text-stone">
              {t("assistant.chat.selectHint")}
            </p>
            <button type="button" className="btn-primary btn-sm mt-1" onClick={() => setNewChatOpen(true)}>
              {t("assistant.chat.startNewChat")}
            </button>
          </div>
        )}
      </section>

      <NewChatDialog
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        onSelect={(conversation) => navigate(`/messages/${conversation.id}`)}
      />
    </div>
  );
}

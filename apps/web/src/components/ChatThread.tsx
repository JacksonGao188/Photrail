import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Copy,
  ImagePlus,
  Loader2,
  Quote,
  Send,
  Smile,
  Trash2,
  X,
} from "lucide-react";
import type { ChatMessage, Conversation } from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { ChatPostCard } from "@/components/ChatPostCard";
import { StickerArt } from "@/components/StickerArt";
import { StickerPicker } from "@/components/StickerPicker";
import { useConfirm } from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";
import { useChatEvents, useOnlineUsers } from "@/lib/chatHooks";
import { useLocale } from "@/i18n/LocaleContext";
import { chatSocket } from "@/lib/chatSocket";
import {
  chatMessageCopyText,
  chatMessageSummary,
  conversationName,
  messageTime,
  replyPreview,
  replyRefOf,
} from "@/lib/chat";
import { findSticker, isEmojiOnly } from "@/lib/stickers";
import type { Sticker } from "@/lib/stickers";
import { cn } from "@/lib/utils";
import * as api from "@/api";

interface MessagePage {
  items: ChatMessage[];
  nextCursor: string | null;
}

interface ChatThreadProps {
  conversation: Conversation;
  onBack?: () => void;
}

export function ChatThread({ conversation, onBack }: ChatThreadProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const online = useOnlineUsers();

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [typingName, setTypingName] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const readTimer = useRef<number | null>(null);
  const typingTimer = useRef<number | null>(null);
  const keepScroll = useRef<{ height: number } | null>(null);
  const atBottom = useRef(true);

  const queryKey = ["chat", "messages", conversation.id] as const;
  const messagesQuery = useQuery({
    queryKey,
    queryFn: () => api.fetchMessages(conversation.id, { limit: 40 }),
    retry: false,
  });

  const items = messagesQuery.data?.items ?? [];
  const peer = conversation.otherUser ?? conversation.members.find((member) => member.id !== user?.id);
  const name = conversationName(conversation, user?.id);
  const peerOnline = peer ? online.has(peer.id) : false;

  const appendMessage = useCallback(
    (message: ChatMessage) => {
      queryClient.setQueryData<MessagePage>(["chat", "messages", conversation.id], (old) => {
        const list = old?.items ?? [];
        if (list.some((item) => item.id === message.id)) return old;
        return { items: [...list, message], nextCursor: old?.nextCursor ?? null };
      });
      void queryClient.invalidateQueries({ queryKey: ["chat", "conversations"] });
    },
    [queryClient, conversation.id],
  );

  const removeMessage = useCallback(
    (messageId: string) => {
      queryClient.setQueryData<MessagePage>(["chat", "messages", conversation.id], (old) => {
        if (!old) return old;
        const items = old.items.filter((item) => item.id !== messageId);
        return items.length === old.items.length ? old : { ...old, items };
      });
    },
    [queryClient, conversation.id],
  );

  const markRead = useCallback(() => {
    if (readTimer.current) return;
    readTimer.current = window.setTimeout(() => {
      readTimer.current = null;
      api
        .markConversationRead(conversation.id)
        .then(() => {
          void queryClient.invalidateQueries({ queryKey: ["chat", "unread"] });
          void queryClient.invalidateQueries({ queryKey: ["chat", "conversations"] });
        })
        .catch(() => undefined);
    }, 600);
  }, [conversation.id, queryClient]);

  // 进入会话即标记已读；切到后台再回来时补一次。
  useEffect(() => {
    markRead();
    return () => {
      if (readTimer.current) {
        window.clearTimeout(readTimer.current);
        readTimer.current = null;
      }
    };
  }, [markRead]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") markRead();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [markRead]);

  useEffect(() => {
    return () => {
      if (typingTimer.current) window.clearTimeout(typingTimer.current);
    };
  }, []);

  useEffect(() => {
    if (!pickerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pickerOpen]);

  useChatEvents((event) => {
    if (event.type === "message" && event.conversationId === conversation.id) {
      appendMessage(event.message);
      setTypingName(null);
      if (event.message.senderId !== user?.id && document.visibilityState === "visible") {
        markRead();
      }
      return;
    }
    if (event.type === "message_deleted" && event.conversationId === conversation.id) {
      removeMessage(event.messageId);
      void queryClient.invalidateQueries({ queryKey: ["chat", "conversations"] });
      return;
    }
    if (event.type === "conversation_deleted" && event.conversationId === conversation.id) {
      queryClient.removeQueries({ queryKey: ["chat", "messages", conversation.id] });
      void queryClient.invalidateQueries({ queryKey: ["chat", "conversations"] });
      // 对方删除会话时给出提示；自己删除时由发起删除的页面负责提示与跳转。
      if (event.userId !== user?.id) toast(t("assistant.chat.deletedByPeerToast"), "info");
      onBack?.();
      return;
    }
    if (
      event.type === "typing" &&
      event.conversationId === conversation.id &&
      event.userId !== user?.id
    ) {
      setTypingName(event.username);
      if (typingTimer.current) window.clearTimeout(typingTimer.current);
      typingTimer.current = window.setTimeout(() => setTypingName(null), 3500);
    }
  });

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (keepScroll.current) {
      // 向上插入历史消息后，保持当前阅读位置而不是跳到底部。
      el.scrollTop += el.scrollHeight - keepScroll.current.height;
      keepScroll.current = null;
    } else if (atBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [items.length, conversation.id]);

  async function sendText() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setDraft("");
    atBottom.current = true;
    try {
      const { message } = await api.sendMessage(conversation.id, {
        kind: "text",
        body,
        replyToId: replyTo?.id,
      });
      appendMessage(message);
      setReplyTo(null);
    } catch (err) {
      setDraft(body);
      toast(err instanceof Error ? err.message : t("assistant.chat.sendFailed"), "error");
    } finally {
      setSending(false);
    }
  }

  // 点击表情插入到光标位置，允许在一句话里混合表情与文字。
  function insertEmoji(emoji: string) {
    const el = inputRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const next = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`.slice(0, 2000);
    setDraft(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + emoji.length;
      el.setSelectionRange(pos, pos);
    });
  }

  async function sendSticker(sticker: Sticker) {
    if (sending) return;
    setSending(true);
    atBottom.current = true;
    try {
      const { message } = await api.sendMessage(conversation.id, {
        kind: "sticker",
        body: sticker.emoji,
        stickerId: sticker.id,
        replyToId: replyTo?.id,
      });
      appendMessage(message);
      setReplyTo(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.chat.stickerFailed"), "error");
    } finally {
      setSending(false);
    }
  }

  async function copyMessage(message: ChatMessage) {
    const text = chatMessageCopyText(message);
    if (!text) {
      toast(t("assistant.chat.nothingToCopy"), "info");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    toast(t("assistant.chat.copied"));
  }

  function startReply(message: ChatMessage) {
    setReplyTo(message);
    inputRef.current?.focus();
  }

  async function handleDeleteMessage(message: ChatMessage) {
    const ok = await confirm({
      title: t("assistant.chat.confirmDeleteMessage.title"),
      description: t("assistant.chat.confirmDeleteMessage.description"),
      confirmText: t("assistant.chat.confirmDeleteMessage.confirm"),
      tone: "danger",
    });
    if (!ok) return;
    try {
      await api.deleteMessage(conversation.id, message.id);
      removeMessage(message.id);
      void queryClient.invalidateQueries({ queryKey: ["chat", "conversations"] });
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.chat.deleteMessageFailed"), "error");
    }
  }

  async function pickImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || uploading) return;
    setUploading(true);
    atBottom.current = true;
    try {
      const media = await api.uploadMedia(file, { kind: "image" });
      const { message } = await api.sendMessage(conversation.id, {
        kind: "image",
        imageUrl: media.url,
        width: media.width,
        height: media.height,
        replyToId: replyTo?.id,
      });
      appendMessage(message);
      setReplyTo(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.chat.imageFailed"), "error");
    } finally {
      setUploading(false);
    }
  }

  async function loadEarlier() {
    const cursor = messagesQuery.data?.nextCursor;
    if (!cursor || loadingEarlier) return;
    setLoadingEarlier(true);
    const el = scrollRef.current;
    keepScroll.current = el ? { height: el.scrollHeight } : null;
    try {
      const page = await api.fetchMessages(conversation.id, { before: cursor, limit: 40 });
      queryClient.setQueryData<MessagePage>(["chat", "messages", conversation.id], (old) => {
        const existing = old?.items ?? [];
        const incoming = page.items.filter((item) => !existing.some((m) => m.id === item.id));
        if (incoming.length === 0) keepScroll.current = null;
        return { items: [...incoming, ...existing], nextCursor: page.nextCursor };
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.chat.loadFailed"), "error");
    } finally {
      setLoadingEarlier(false);
    }
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void sendText();
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-paper">
      <header className="flex items-center gap-3 border-b border-line px-3 py-2.5 sm:px-4">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink transition hover:bg-cream md:hidden"
            aria-label={t("assistant.chat.backToListAria")}
          >
            <ArrowLeft size={20} />
          </button>
        )}
        {peer ? (
          <Link to={`/u/${peer.username}`} className="relative shrink-0">
            <Avatar name={peer.displayName} src={peer.avatarUrl} size="md" ring={false} />
            {peerOnline && (
              <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-paper bg-emerald-500" />
            )}
          </Link>
        ) : (
          <Avatar name={name} size="md" ring={false} />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{name}</p>
          <p className="truncate text-[11px] text-stone">
            {typingName
              ? t("assistant.chat.typing", { name: typingName })
              : peerOnline
                ? t("assistant.chat.online")
                : peer
                  ? `@${peer.username}`
                  : conversation.members.length > 2
                    ? t("assistant.chat.memberCount", { count: conversation.members.length })
                    : ""}
          </p>
        </div>
        {peer && (
          <Link
            to={`/u/${peer.username}`}
            className="hidden shrink-0 text-[11px] text-stone transition hover:text-ink sm:block"
          >
            {t("assistant.chat.viewProfile")}
          </Link>
        )}
      </header>

      <div
        ref={scrollRef}
        onScroll={(event) => {
          const el = event.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-4"
      >
        {messagesQuery.isLoading ? (
          <div className="flex h-full items-center justify-center text-stone">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : messagesQuery.isError ? (
          <p className="py-16 text-center text-xs text-stone">
            {t("assistant.chat.loadMessagesFailed")}
          </p>
        ) : (
          <>
            {messagesQuery.data?.nextCursor && (
              <div className="pb-3 text-center">
                <button
                  type="button"
                  onClick={() => void loadEarlier()}
                  disabled={loadingEarlier}
                  className="btn-ghost btn-sm"
                >
                  {loadingEarlier ? <Loader2 size={13} className="animate-spin" /> : null}
                  {t("assistant.chat.loadEarlier")}
                </button>
              </div>
            )}
            {items.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 py-16 text-center">
                <span className="flex h-14 w-14 items-center justify-center rounded-full border border-line text-stone">
                  <Send size={22} strokeWidth={1.5} />
                </span>
                <p className="text-sm font-medium">{t("assistant.chat.emptyTitle")}</p>
                <p className="max-w-[220px] text-xs leading-relaxed text-stone">
                  {t("assistant.chat.emptyHint")}
                </p>
              </div>
            ) : (
              items.map((message, index) => {
                const mine = message.senderId === user?.id;
                const previous = items[index - 1];
                const showAvatar = !mine && (!previous || previous.senderId !== message.senderId);
                return (
                  <MessageRow
                    key={message.id}
                    message={message}
                    mine={mine}
                    showAvatar={showAvatar}
                    onReply={startReply}
                    onCopy={(message) => void copyMessage(message)}
                    onDelete={mine ? handleDeleteMessage : undefined}
                  />
                );
              })
            )}
            {typingName && (
              <div className="flex items-center gap-2 pl-9 pt-1 text-[11px] text-stone">
                <span className="flex gap-0.5">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone [animation-delay:-0.2s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone [animation-delay:-0.1s]" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone" />
                </span>
                {t("assistant.chat.typingIndicator")}
              </div>
            )}
          </>
        )}
      </div>

      <footer className="relative border-t border-line p-2.5">
        {pickerOpen && (
          <StickerPicker
            onEmoji={insertEmoji}
            onSticker={(sticker) => void sendSticker(sticker)}
            disabled={sending}
          />
        )}
        {replyTo && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-line bg-cream px-2.5 py-1.5">
            <div className="h-8 w-0.5 shrink-0 rounded-full bg-ink/40" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[11px] font-medium text-ink-soft">
                {t("assistant.chat.replyTo", {
                  name:
                    replyTo.senderId === user?.id
                      ? t("assistant.chat.replySelf")
                      : replyTo.user?.displayName ?? t("assistant.chat.replyOther"),
                })}
              </p>
              <p className="truncate text-[11px] text-stone">{chatMessageSummary(replyTo)}</p>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-stone transition hover:bg-paper hover:text-ink"
              aria-label={t("assistant.chat.cancelQuoteAria")}
            >
              <X size={14} />
            </button>
          </div>
        )}
        <div className="flex items-end gap-2">
          <div className="flex shrink-0 items-center self-center">
            <button
              type="button"
              onClick={() => setPickerOpen((open) => !open)}
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition hover:bg-cream",
                pickerOpen ? "bg-cream text-ink-soft" : "text-ink",
              )}
              aria-label={
                pickerOpen ? t("assistant.chat.hideEmojiAria") : t("assistant.chat.showEmojiAria")
              }
              aria-expanded={pickerOpen}
            >
              <Smile size={19} />
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink transition hover:bg-cream disabled:opacity-50"
              aria-label={t("assistant.chat.sendImageAria")}
            >
              {uploading ? <Loader2 size={18} className="animate-spin" /> : <ImagePlus size={19} />}
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(event) => void pickImage(event)}
          />
          <textarea
            ref={inputRef}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              if (event.target.value.trim()) chatSocket.sendTyping(conversation.id);
            }}
            onKeyDown={handleKeyDown}
            rows={1}
            maxLength={2000}
            placeholder={t("assistant.chat.inputPlaceholder")}
            className="field max-h-32 min-h-[42px] flex-1 resize-none py-2.5"
          />
          <button
            type="button"
            onClick={() => void sendText()}
            disabled={!draft.trim() || sending}
            className="btn-primary h-[42px] shrink-0 px-3"
            aria-label={t("assistant.input.sendAria")}
          >
            {sending ? <Loader2 size={17} className="animate-spin" /> : <Send size={17} />}
          </button>
        </div>
      </footer>
    </div>
  );
}

function MessageRow({
  message,
  mine,
  showAvatar,
  onReply,
  onCopy,
  onDelete,
}: {
  message: ChatMessage;
  mine: boolean;
  showAvatar: boolean;
  onReply: (message: ChatMessage) => void;
  onCopy: (message: ChatMessage) => void;
  onDelete?: (message: ChatMessage) => void;
}) {
  const { t } = useLocale();
  if (message.kind === "system") {
    return <p className="py-2 text-center text-[11px] text-stone">{message.body}</p>;
  }
  const imageUrl =
    typeof message.metadata?.url === "string" ? (message.metadata.url as string) : "";
  const stickerId =
    typeof message.metadata?.stickerId === "string" ? (message.metadata.stickerId as string) : "";
  const sticker = message.kind === "sticker" ? findSticker(stickerId) : undefined;
  const emojiOnly = message.kind === "text" && isEmojiOnly(message.body);
  const hasCaption = Boolean(message.body) && (message.kind === "post" || message.kind === "image");
  const reply = replyRefOf(message);
  // 微信式的引用：文字气泡把引用块放进气泡内部，其它类型（图片/表情/转发）放在气泡上方。
  const inlineQuote = Boolean(reply) && message.kind === "text" && !emojiOnly;

  const toolbar = (
    <div className="mb-4 flex shrink-0 items-center gap-0.5 opacity-60 transition focus-within:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
      <button
        type="button"
        onClick={() => onReply(message)}
        className="flex h-6 w-6 items-center justify-center rounded-full text-stone/70 transition hover:bg-cream hover:text-ink"
        aria-label={t("assistant.chat.replyAria")}
        title={t("assistant.chat.replyAria")}
      >
        <Quote size={13} />
      </button>
      <button
        type="button"
        onClick={() => onCopy(message)}
        className="flex h-6 w-6 items-center justify-center rounded-full text-stone/70 transition hover:bg-cream hover:text-ink"
        aria-label={t("assistant.chat.copyMessageAria")}
        title={t("assistant.chat.copyTitle")}
      >
        <Copy size={13} />
      </button>
      {mine && onDelete && (
        <button
          type="button"
          onClick={() => onDelete(message)}
          className="flex h-6 w-6 items-center justify-center rounded-full text-stone/70 transition hover:bg-cream hover:text-ink-soft"
          aria-label={t("assistant.chat.deleteMessageAria")}
          title={t("assistant.chat.deleteMessageTitle")}
        >
          <Trash2 size={13} />
        </button>
      )}
    </div>
  );

  return (
    <div className={cn("group flex items-end gap-2 py-0.5", mine ? "justify-end" : "justify-start")}>
      {!mine && (
        <span className="flex w-7 shrink-0 justify-center">
          {showAvatar && message.user && (
            <Avatar name={message.user.displayName} src={message.user.avatarUrl} size="xs" ring={false} />
          )}
        </span>
      )}
      {mine && toolbar}
      <div className={cn("flex max-w-[78%] flex-col", mine ? "items-end" : "items-start")}>
        {reply && !inlineQuote && (
          <div
            className={cn(
              "mb-1 max-w-full rounded-lg border-l-2 border-stone/40 bg-cream px-2 py-1 text-[11px] leading-snug text-stone",
              mine ? "self-end text-right" : "self-start text-left",
            )}
          >
            <p className="line-clamp-2 break-words">
              <span className="font-medium text-ink-soft">
                {t("assistant.chat.senderWithColon", { name: reply.senderName })}
              </span>
              {replyPreview(reply)}
            </p>
          </div>
        )}
        {message.kind === "post" && message.post ? (
          <ChatPostCard post={message.post} />
        ) : message.kind === "image" && imageUrl ? (
          <img
            src={imageUrl}
            alt={t("assistant.chat.imageAlt")}
            loading="lazy"
            className="max-h-72 max-w-full rounded-2xl border border-line object-cover"
          />
        ) : message.kind === "sticker" ? (
          sticker ? (
            <StickerArt sticker={sticker} />
          ) : (
            <span className="px-1 text-[56px] leading-none">{message.body || "🎨"}</span>
          )
        ) : emojiOnly ? (
          <span className="px-1 text-[38px] leading-tight">{message.body}</span>
        ) : (
          <div
            className={cn(
              "max-w-full break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
              mine ? "rounded-br-md bg-ink text-paper" : "rounded-bl-md bg-mist text-ink",
            )}
          >
            {inlineQuote && reply && (
              <div
                className={cn(
                  "mb-1.5 max-w-full rounded-md px-2 py-1 text-[11px] leading-snug",
                  mine ? "bg-paper/15 text-paper/90" : "bg-ink/[0.06] text-stone",
                )}
              >
                <p className="line-clamp-2 break-words">
                  <span className={cn("font-medium", mine ? "text-paper" : "text-ink-soft")}>
                    {t("assistant.chat.senderWithColon", { name: reply.senderName })}
                  </span>
                  {replyPreview(reply)}
                </p>
              </div>
            )}
            <span className="whitespace-pre-wrap">{message.body}</span>
          </div>
        )}
        {hasCaption && <p className="mt-1 px-1 text-[13px] leading-relaxed text-ink-soft">{message.body}</p>}
        <span className="mt-0.5 px-1 text-[10px] text-stone">{messageTime(message.createdAt)}</span>
      </div>
      {!mine && toolbar}
    </div>
  );
}

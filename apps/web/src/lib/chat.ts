import type {
  ChatMessage,
  ChatPostSnapshot,
  ChatReplyRef,
  Conversation,
  MessageKind,
} from "@photrail/shared";
import { getStoredLocale, translate } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";

function tr(key: MessageKey, vars?: Record<string, string | number>): string {
  return translate(getStoredLocale(), key, vars);
}

export function conversationName(conversation: Conversation, viewerId?: string): string {
  if (conversation.otherUser?.displayName) return conversation.otherUser.displayName;
  if (conversation.title) return conversation.title;
  const others = conversation.members.filter((member) => member.id !== viewerId);
  const names = (others.length > 0 ? others : conversation.members).map((member) => member.displayName);
  return names.join(tr("assistant.chat.nameSeparator")) || tr("assistant.chat.unnamed");
}

export function conversationPreview(conversation: Conversation, viewerId?: string): string {
  const last = conversation.lastMessage;
  if (!last) return tr("assistant.chat.startChat");
  const prefix = last.senderId === viewerId ? tr("assistant.chat.youPrefix") : "";
  if (last.kind === "post") {
    const title = last.post?.title || last.post?.content || tr("assistant.chat.postFallback");
    return `${prefix}${tr("assistant.chat.previewPost", { title })}`;
  }
  if (last.kind === "image") return `${prefix}${tr("assistant.chat.previewImage")}`;
  if (last.kind === "sticker") return `${prefix}${tr("assistant.chat.previewSticker")}`;
  return `${prefix}${last.body}`;
}

/** 转发卡片点击后跳转的站内地址，攻略/路线作品走各自详情页。 */
export function chatPostHref(post: ChatPostSnapshot): string {
  if (post.guideId) return `/guides/${post.guideId}`;
  if (post.routeId) return `/routes/${post.routeId}`;
  return `/posts/${post.id}`;
}

/** 引用块 / 引用输入框里展示的被引用内容。 */
export function replyPreview(reply: ChatReplyRef): string {
  if (reply.kind === "image") return tr("assistant.chat.previewImage");
  if (reply.kind === "sticker") return reply.body || tr("assistant.chat.previewSticker");
  if (reply.kind === "post") return reply.postTitle || reply.body || tr("assistant.chat.previewPostLabel");
  return reply.body?.trim() || tr("assistant.chat.messageFallback");
}

/** 从消息 metadata 中读取引用摘要，非法数据直接忽略。 */
export function replyRefOf(message: ChatMessage): ChatReplyRef | undefined {
  const raw = message.metadata?.replyTo;
  if (!raw || typeof raw !== "object") return undefined;
  const ref = raw as Partial<ChatReplyRef>;
  if (typeof ref.messageId !== "string" || !ref.messageId) return undefined;
  return {
    messageId: ref.messageId,
    senderId: typeof ref.senderId === "string" ? ref.senderId : "",
    senderName: typeof ref.senderName === "string" ? ref.senderName : tr("assistant.chat.unknownSender"),
    kind: (ref.kind as MessageKind) ?? "text",
    body: typeof ref.body === "string" ? ref.body : undefined,
    postTitle: typeof ref.postTitle === "string" ? ref.postTitle : undefined,
  };
}

/** 引用输入框顶部显示的消息摘要。 */
export function chatMessageSummary(message: ChatMessage): string {
  if (message.kind === "image") return tr("assistant.chat.previewImage");
  if (message.kind === "sticker") return message.body || tr("assistant.chat.previewSticker");
  if (message.kind === "post") {
    return message.post?.title || message.post?.content || tr("assistant.chat.previewPostLabel");
  }
  return message.body;
}

/** 复制消息时写入剪贴板的内容；图片复制原图地址。 */
export function chatMessageCopyText(message: ChatMessage): string {
  if (message.kind === "post") {
    return [message.post?.title, message.post?.content].filter(Boolean).join("\n");
  }
  if (message.kind === "image") {
    return typeof message.metadata?.url === "string" ? (message.metadata.url as string) : "";
  }
  return message.body;
}

export function messageTime(value: string | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const locale = getStoredLocale() === "en" ? "en-US" : "zh-CN";
  return d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

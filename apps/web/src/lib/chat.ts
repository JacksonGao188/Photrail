import type {
  ChatMessage,
  ChatPostSnapshot,
  ChatReplyRef,
  Conversation,
  MessageKind,
} from "@photrail/shared";

export function conversationName(conversation: Conversation, viewerId?: string): string {
  if (conversation.otherUser?.displayName) return conversation.otherUser.displayName;
  if (conversation.title) return conversation.title;
  const others = conversation.members.filter((member) => member.id !== viewerId);
  const names = (others.length > 0 ? others : conversation.members).map((member) => member.displayName);
  return names.join("、") || "会话";
}

export function conversationPreview(conversation: Conversation, viewerId?: string): string {
  const last = conversation.lastMessage;
  if (!last) return "开始聊天";
  const prefix = last.senderId === viewerId ? "你：" : "";
  if (last.kind === "post") {
    const title = last.post?.title || last.post?.content || "动态";
    return `${prefix}[动态] ${title}`;
  }
  if (last.kind === "image") return `${prefix}[图片]`;
  if (last.kind === "sticker") return `${prefix}[表情包]`;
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
  if (reply.kind === "image") return "[图片]";
  if (reply.kind === "sticker") return reply.body || "[表情包]";
  if (reply.kind === "post") return reply.postTitle || reply.body || "[动态]";
  return reply.body?.trim() || "消息";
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
    senderName: typeof ref.senderName === "string" ? ref.senderName : "对方",
    kind: (ref.kind as MessageKind) ?? "text",
    body: typeof ref.body === "string" ? ref.body : undefined,
    postTitle: typeof ref.postTitle === "string" ? ref.postTitle : undefined,
  };
}

/** 引用输入框顶部显示的消息摘要。 */
export function chatMessageSummary(message: ChatMessage): string {
  if (message.kind === "image") return "[图片]";
  if (message.kind === "sticker") return message.body || "[表情包]";
  if (message.kind === "post") return message.post?.title || message.post?.content || "[动态]";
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
  return d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
}

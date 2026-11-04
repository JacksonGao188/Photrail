import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Eye, Loader2, Sparkles } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { AssistantMessageRow } from "@/components/AssistantMessage";
import { ApiError, fetchAIAssistantSharedConversation } from "@/api";
import { formatDate } from "@/lib/utils";

/**
 * 只读分享页：不需要登录，也不加载模型配置。
 * 只要分享 token 仍然有效就能查看；作者停止分享后接口返回 404。
 */
export function AssistantSharePage() {
  const { token = "" } = useParams();
  const { user } = useAuth();

  const query = useQuery({
    queryKey: ["assistant", "share", token],
    queryFn: () => fetchAIAssistantSharedConversation(token),
    enabled: Boolean(token),
    retry: false,
  });

  if (query.isLoading) {
    return (
      <div className="flex min-h-[60dvh] items-center justify-center text-stone">
        <Loader2 className="animate-spin" size={22} />
      </div>
    );
  }

  if (query.isError || !query.data) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="mx-auto flex max-w-md flex-col items-center px-5 py-24 text-center">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-coral-soft text-coral">
          <Sparkles size={24} />
        </span>
        <h1 className="display mt-5 text-xl font-semibold">
          {notFound ? "分享已失效" : "暂时无法打开分享"}
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-stone">
          {notFound
            ? "这段对话可能已停止分享或被删除，请向分享者确认链接是否仍然有效。"
            : query.error instanceof Error
              ? query.error.message
              : "请稍后再试。"}
        </p>
        <Link to="/" className="btn-primary mt-6">
          去首页看看
        </Link>
      </div>
    );
  }

  const { conversation, items } = query.data;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="border-b border-line pb-5">
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-stone">
          <Eye size={13} className="text-pine" />
          共享对话 · 只读
        </p>
        <h1 className="display mt-2 text-[22px] font-semibold leading-snug sm:text-[26px]">
          {conversation.title || "未命名对话"}
        </h1>
        <p className="mt-1.5 text-[11px] text-stone">
          最后更新于 {formatDate(conversation.updatedAt)}
          <span className="mx-1.5">·</span>
          由对话作者主动分享
        </p>
      </header>

      <div className="mt-6 space-y-6">
        {items.map((message) => (
          <AssistantMessageRow key={message.id} message={message} />
        ))}
      </div>

      <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-[11.5px] text-stone">
        <span>此页面为只读分享，内容以分享时的对话记录为准。</span>
        <Link
          to={user ? "/assistant" : "/auth?next=%2Fassistant"}
          className="rounded-lg border border-line px-3 py-1.5 font-medium text-ink-soft transition hover:bg-cream"
        >
          {user ? "去我的 AI 助手" : "登录后使用 AI 助手"}
        </Link>
      </footer>
    </div>
  );
}

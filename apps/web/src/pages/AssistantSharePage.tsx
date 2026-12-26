import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Eye, Loader2, Sparkles } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { AssistantMessageRow } from "@/components/AssistantMessage";
import { ApiError, fetchAIAssistantSharedConversation } from "@/api";
import { useLocale } from "@/i18n/LocaleContext";
import { formatDate } from "@/lib/utils";

/**
 * 只读分享页：不需要登录，也不加载模型配置。
 * 只要分享 token 仍然有效就能查看；作者停止分享后接口返回 404。
 */
export function AssistantSharePage() {
  const { token = "" } = useParams();
  const { user } = useAuth();
  const { t } = useLocale();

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
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-mist text-ink-soft">
          <Sparkles size={24} />
        </span>
        <h1 className="display mt-5 text-xl font-medium">
          {notFound ? t("assistant.sharePage.invalidTitle") : t("assistant.sharePage.unavailableTitle")}
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-stone">
          {notFound
            ? t("assistant.sharePage.invalidDesc")
            : query.error instanceof Error
              ? query.error.message
              : t("assistant.sharePage.tryLater")}
        </p>
        <Link to="/" className="btn-primary mt-6">
          {t("assistant.sharePage.home")}
        </Link>
      </div>
    );
  }

  const { conversation, items } = query.data;

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <header className="border-b border-line pb-5">
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-stone">
          <Eye size={13} className="text-ink-soft" />
          {t("assistant.sharePage.badge")}
        </p>
        <h1 className="display mt-2 text-[22px] font-medium leading-snug sm:text-[26px]">
          {conversation.title || t("assistant.sharePage.untitled")}
        </h1>
        <p className="mt-1.5 text-[11px] text-stone">
          {t("assistant.sharePage.updatedAt", { date: formatDate(conversation.updatedAt) })}
          <span className="mx-1.5">·</span>
          {t("assistant.sharePage.sharedByAuthor")}
        </p>
      </header>

      <div className="mt-6 space-y-6">
        {items.map((message) => (
          <AssistantMessageRow key={message.id} message={message} />
        ))}
      </div>

      <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5 text-[11.5px] text-stone">
        <span>{t("assistant.sharePage.footer")}</span>
        <Link
          to={user ? "/assistant" : "/auth?next=%2Fassistant"}
          className="rounded-lg border border-line px-3 py-1.5 font-medium text-ink-soft transition hover:bg-cream"
        >
          {user ? t("assistant.sharePage.myAssistant") : t("assistant.sharePage.login")}
        </Link>
      </footer>
    </div>
  );
}

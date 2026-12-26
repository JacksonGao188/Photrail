import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Sparkles, X, XCircle } from "lucide-react";
import { useAuth } from "@/auth/AuthContext";
import { useLocale } from "@/i18n/LocaleContext";
import {
  type AssistantCompletion,
  consumeAssistantCompletion,
  getAssistantCompletions,
  resumeAssistantTasks,
  subscribeAssistantRuntime,
} from "@/lib/assistantRuntime";
import { cn } from "@/lib/utils";

/** 同时最多展示几条，避免刷屏 */
const MAX_VISIBLE = 3;
/** 超过这个时间的旧结果不再提醒（比如离开页面很久后才回来） */
const MAX_AGE_MS = 5 * 60 * 1000;
/** 无人操作时自动消失 */
const AUTO_DISMISS_MS = 15_000;

const ASSISTANT_PREFIX = "/assistant/";

/**
 * 长任务完成提醒：AI 回复结束而用户已经不在那段对话里时，
 * 在右下角弹出一条可点击的通知，点击直达对应对话。
 * 用户就停在那段对话里时不打扰，只静默消费掉事件。
 */
export function AssistantCompletions() {
  const { user } = useAuth();
  const { t } = useLocale();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [items, setItems] = useState<AssistantCompletion[]>([]);
  const [visible, setVisible] = useState<AssistantCompletion[]>([]);
  const seenRef = useRef(new Set<string>());

  useEffect(() => {
    if (!user) {
      setItems([]);
      return;
    }
    const sync = () => setItems(getAssistantCompletions(user.id));
    sync();
    return subscribeAssistantRuntime(sync);
  }, [user]);

  // 刷新页面后，从服务端恢复所有排队中/执行中的任务。
  useEffect(() => {
    if (!user) return;
    void resumeAssistantTasks(user.id);
    const onVisible = () => {
      if (document.visibilityState === "visible") void resumeAssistantTasks(user.id);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [user]);

  useEffect(() => {
    if (!user || items.length === 0) return;

    const currentId = pathname.startsWith(ASSISTANT_PREFIX)
      ? pathname.slice(ASSISTANT_PREFIX.length).split("/")[0]
      : "";

    for (const item of items) {
      if (seenRef.current.has(item.id)) continue;
      seenRef.current.add(item.id);
      consumeAssistantCompletion(item.id);
      void queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });

      // 用户正看着这段对话时不需要再提醒。
      const viewing = currentId !== "" && currentId === item.conversationId;
      if (viewing) continue;

      if (Date.now() - item.createdAt > MAX_AGE_MS) continue;

      setVisible((prev) => [...prev.filter((n) => n.id !== item.id), item].slice(-MAX_VISIBLE));
    }
  }, [items, user, pathname, queryClient]);

  useEffect(() => {
    if (visible.length === 0) return;
    const timer = window.setTimeout(() => {
      setVisible((prev) => prev.slice(1));
    }, AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!user || visible.length === 0) return null;

  function dismiss(id: string) {
    setVisible((prev) => prev.filter((item) => item.id !== id));
  }

  function open(item: AssistantCompletion) {
    dismiss(item.id);
    navigate(`/assistant/${item.conversationId}`);
  }

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-end px-3 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:px-0"
      aria-live="polite"
    >
      <div className="pointer-events-auto flex w-full max-w-sm flex-col gap-2">
        {visible.map((item) => (
          <div
            key={item.id}
            className="overflow-hidden rounded-2xl border border-line bg-paper shadow-2xl shadow-ink/10"
          >
            <div className="flex items-start gap-2 p-2.5">
              <button
                type="button"
                onClick={() => open(item)}
                className="flex min-w-0 flex-1 items-start gap-2.5 rounded-xl p-1 text-left transition hover:bg-cream"
              >
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-paper",
                    item.ok ? "bg-ink" : "bg-like",
                  )}
                >
                  {item.ok ? <Sparkles size={15} /> : <XCircle size={15} />}
                </span>
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-ink">
                    {item.ok ? t("assistant.completion.ok") : t("assistant.completion.failed")}
                  </span>
                  <span className="mt-0.5 block truncate text-[11px] font-medium text-ink-soft">
                    {item.title}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-stone">
                    {item.preview}
                  </span>
                  <span className="mt-1 block text-[10.5px] font-medium text-ink-soft">
                    {t("assistant.completion.viewConversation")}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-stone transition hover:bg-cream hover:text-ink"
                aria-label={t("assistant.completion.dismissAria")}
              >
                <X size={14} />
              </button>
            </div>
            <div className={cn("h-0.5 w-full", item.ok ? "bg-ink/40" : "bg-like/40")} />
          </div>
        ))}
      </div>
    </div>
  );
}

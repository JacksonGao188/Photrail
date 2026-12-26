import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp,
  Bot,
  ChevronRight,
  Database,
  KeyRound,
  Link2,
  Link2Off,
  Loader2,
  Menu,
  MessageSquare,
  MoreHorizontal,
  PenLine,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { AIAssistantConversation } from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { AIAssistantSettingsForm } from "@/components/AIAssistantSettings";
import { AssistantMessageRow } from "@/components/AssistantMessage";
import { useConfirm } from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";
import { getStoredLocale, translate, useLocale } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";
import { cn, timeAgo } from "@/lib/utils";
import * as api from "@/api";
import {
  clearAssistantRuntime,
  findPendingConversation,
  loadAssistantMessages,
  resumeAssistantTasks,
  sendAssistantMessage,
  useAssistantRuntime,
} from "@/lib/assistantRuntime";

type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

const SUGGESTIONS = [
  {
    icon: Database,
    labelKey: "assistant.suggestions.report.label",
    promptKey: "assistant.suggestions.report.prompt",
  },
  {
    icon: PenLine,
    labelKey: "assistant.suggestions.post.label",
    promptKey: "assistant.suggestions.post.prompt",
  },
  {
    icon: Send,
    labelKey: "assistant.suggestions.dm.label",
    promptKey: "assistant.suggestions.dm.prompt",
  },
  {
    icon: Search,
    labelKey: "assistant.suggestions.insights.label",
    promptKey: "assistant.suggestions.insights.prompt",
  },
] as const;

const CAPABILITIES = [
  {
    icon: Database,
    titleKey: "assistant.capabilities.report.title",
    hintKey: "assistant.capabilities.report.hint",
    promptKey: "assistant.capabilities.report.prompt",
  },
  {
    icon: PenLine,
    titleKey: "assistant.capabilities.post.title",
    hintKey: "assistant.capabilities.post.hint",
    promptKey: "assistant.capabilities.post.prompt",
  },
  {
    icon: Send,
    titleKey: "assistant.capabilities.dm.title",
    hintKey: "assistant.capabilities.dm.hint",
    promptKey: "assistant.capabilities.dm.prompt",
  },
  {
    icon: Search,
    titleKey: "assistant.capabilities.search.title",
    hintKey: "assistant.capabilities.search.hint",
    promptKey: "assistant.capabilities.search.prompt",
  },
] as const;

/** 思考提示按耗时推进，比固定轮播更像真实处理过程。 */
const THINKING_STAGES = [
  "assistant.thinking.stage0",
  "assistant.thinking.stage1",
  "assistant.thinking.stage2",
  "assistant.thinking.stage3",
] as const;

function thinkingStage(seconds: number): number {
  if (seconds < 4) return 0;
  if (seconds < 12) return 1;
  if (seconds < 28) return 2;
  return 3;
}

/** 任务进行中每秒更新的计时器，用于思考提示的耗时展示。 */
function useThinkingClock(active: boolean): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    setSeconds(0);
    if (!active) return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return seconds;
}

const PROVIDER_LABELS: Record<string, string> = {
  deepseek: "DeepSeek",
  anthropic: "Claude",
};

export function AssistantPage() {
  const { user, loading: authLoading } = useAuth();
  const { conversationId = "" } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const { t } = useLocale();

  const activeId = conversationId;
  const userId = user?.id ?? "";
  // 任务状态存在模块级 store 里，按「用户 + 会话」隔离；
  // 切换菜单导致页面卸载后任务仍然继续，回来后状态和结果都还在。
  const runtime = useAssistantRuntime(userId, activeId);
  const messages = runtime.messages;
  const pending = runtime.pending;
  const loadingMessages = runtime.loading;

  const [input, setInput] = useState("");
  const [sendBusy, setSendBusy] = useState(false);
  const [creatingChat, setCreatingChat] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<AIAssistantConversation | null>(null);
  // 刚完成、需要播打字机效果的那条助手消息。
  const [typedMessageId, setTypedMessageId] = useState<string | null>(null);
  const thinkingSeconds = useThinkingClock(pending);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingRedirectRef = useRef(false);
  const prevPendingRef = useRef({ conversationId: activeId, pending });

  const settingsQuery = useQuery({
    queryKey: ["assistant", "settings"],
    queryFn: api.fetchAIAssistantSettings,
    enabled: Boolean(user),
  });
  const settings = settingsQuery.data?.settings;
  const configured = Boolean(settings?.configured);

  const conversations = useQuery({
    queryKey: ["assistant", "conversations"],
    queryFn: api.fetchAIAssistantConversations,
    enabled: Boolean(user) && configured,
  });

  const activeConversation =
    conversations.data?.items.find((item) => item.id === activeId) ?? null;
  const provider = settings?.provider ?? "";
  const providerLabel =
    PROVIDER_LABELS[provider] ??
    (provider === "compatible" ? t("assistant.provider.compatible") : t("assistant.provider.unconfigured"));

  useEffect(() => {
    if (!user) return;
    // 恢复未完成任务（刷新页面后也能看到「处理中」与完成提醒）。
    void resumeAssistantTasks(user.id);
    if (!activeId) return;
    let cancelled = false;
    void loadAssistantMessages(user.id, activeId).catch((err) => {
      if (cancelled) return;
      toast(err instanceof Error ? err.message : t("assistant.toast.loadFailed"), "error");
    });
    return () => {
      cancelled = true;
    };
  }, [activeId, user, toast]);

  // 从别的菜单回到 /assistant 时，如果有进行中的任务，自动回到那段对话。
  // 点击「新对话」进入时会带上 freshChat 标记，属于明确的新建意图，不跳转。
  useEffect(() => {
    if (!user || activeId || pendingRedirectRef.current) return;

    let cancelled = false;
    const goToPending = () => {
      if (cancelled || pendingRedirectRef.current) return;
      const pendingId = findPendingConversation(user.id);
      if (!pendingId) return;
      pendingRedirectRef.current = true;
      navigate(`/assistant/${pendingId}`, { replace: true });
    };

    // 同一次 SPA 会话里的任务已经在 store 中；刷新后需要等任务列表恢复。
    goToPending();
    void resumeAssistantTasks(user.id).then(goToPending);
    return () => {
      cancelled = true;
    };
  }, [user, activeId, navigate]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, pending, loadingMessages]);

  // 任务从「进行中」变成「已完成」的那一帧，记下最新一条助手回答，
  // 只给它播一次打字机效果；切换会话或历史消息都不重播。
  // 用 layout effect 是为了在浏览器绘制前完成切换，避免完整答案先闪一下。
  useLayoutEffect(() => {
    const prev = prevPendingRef.current;
    prevPendingRef.current = { conversationId: activeId, pending };
    if (prev.conversationId !== activeId || !prev.pending || pending) return;
    const last = messages[messages.length - 1];
    if (last?.role === "assistant" && !last.id.startsWith("local-") && !last.metadata?.error) {
      setTypedMessageId(last.id);
    }
  }, [activeId, pending, messages]);

  useEffect(() => {
    setTypedMessageId(null);
  }, [activeId]);

  const finishTyping = useCallback(() => setTypedMessageId(null), []);

  // 打字机让消息内容不断变高：用户仍停留在底部附近时跟随滚动，
  // 主动往上翻看旧内容时则保持不动。
  const followTyping = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (distance < 160) el.scrollTop = el.scrollHeight;
  }, []);

  async function removeConversation(conv: AIAssistantConversation) {
    const ok = await confirm({
      title: t("assistant.confirm.delete.title"),
      description: t("assistant.confirm.delete.description", { title: conv.title }),
      confirmText: t("assistant.confirm.delete.confirm"),
      tone: "danger",
    });
    if (!ok) return;
    try {
      await api.deleteAIAssistantConversation(conv.id);
      clearAssistantRuntime(user?.id ?? "", conv.id);
      if (conv.id === activeId) navigate("/assistant", { replace: true });
      await queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });
      toast(t("assistant.toast.deleted"));
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.toast.deleteFailed"), "error");
    }
  }

  async function togglePin(conv: AIAssistantConversation) {
    try {
      await api.updateAIAssistantConversation(conv.id, { pinned: !conv.pinned });
      await queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });
      toast(t(conv.pinned ? "assistant.toast.unpinned" : "assistant.toast.pinned"));
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.toast.pinFailed"), "error");
    }
  }

  async function copyShareLink(conv: AIAssistantConversation) {
    let url = "";
    try {
      const { path } = await api.shareAIAssistantConversation(conv.id);
      url = `${window.location.origin}${path}`;
      await copyText(url);
      await queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });
      toast(t("assistant.share.copied"));
    } catch (err) {
      // 分享可能已经开启成功，只是浏览器不允许写剪贴板：把链接直接给用户。
      const message = err instanceof Error ? err.message : t("assistant.share.copyFailed");
      toast(url ? t("assistant.share.copyFailedWithUrl", { message, url }) : message, "error");
    }
  }

  async function stopSharing(conv: AIAssistantConversation) {
    try {
      await api.unshareAIAssistantConversation(conv.id);
      await queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });
      toast(t("assistant.share.stopped"));
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.share.stopFailed"), "error");
    }
  }

  async function renameConversation(conv: AIAssistantConversation, title: string) {
    await api.updateAIAssistantConversation(conv.id, { title });
    await queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });
    toast(t("assistant.toast.renamed"));
  }

  async function newChat() {
    // 立即创建一个独立会话：允许多个会话并行，且不会打断任何正在执行的任务。
    if (!user || creatingChat) return;
    setCreatingChat(true);
    setDrawerOpen(false);
    setInput("");
    try {
      const { conversation } = await api.createAIAssistantConversation();
      await queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });
      navigate(`/assistant/${conversation.id}`, { replace: true });
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.toast.newChatFailed"), "error");
    } finally {
      setCreatingChat(false);
      window.setTimeout(() => textareaRef.current?.focus(), 40);
    }
  }

  function resizeTextarea() {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  async function send(raw?: string) {
    const text = (raw ?? input).trim();
    if (!text || !user || sendBusy) return;
    if (activeId && pending) return;
    if (text.length > 4000) {
      toast(t("assistant.toast.messageTooLong"), "error");
      return;
    }

    setSendBusy(true);
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.focus();
    }

    try {
      let targetId = activeId;
      if (!targetId) {
        // 每次新对话都创建独立会话，允许同时进行多个任务。
        const { conversation } = await api.createAIAssistantConversation();
        targetId = conversation.id;
        navigate(`/assistant/${targetId}`, { replace: true });
        void queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });
      }
      // 只入队；结果在任务完成后由服务端通过 WebSocket 推送回来。
      await sendAssistantMessage(user.id, targetId, text);
      await queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });
    } catch (err) {
      toast(err instanceof Error ? err.message : t("assistant.toast.sendFailed"), "error");
    } finally {
      setSendBusy(false);
      window.setTimeout(() => {
        resizeTextarea();
        textareaRef.current?.focus();
      }, 30);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  function useSuggestion(prompt: string) {
    setDrawerOpen(false);
    void send(prompt);
  }

  const list = conversations.data?.items ?? [];
  const showWelcome = !loadingMessages && messages.length === 0;

  if (authLoading) {
    return (
      <div className="-mb-20 flex h-[calc(100dvh-7rem)] items-center justify-center lg:mb-0 lg:h-dvh">
        <Loader2 className="animate-spin text-stone" size={22} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="-mb-20 flex h-[calc(100dvh-7rem)] items-center justify-center px-5 lg:mb-0 lg:h-dvh">
        <div className="surface w-full max-w-sm p-8 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-ink text-paper">
            <Sparkles size={24} />
          </span>
          <h1 className="display mt-5 text-xl font-medium">{t("assistant.auth.title")}</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-stone">
            {t("assistant.auth.description")}
          </p>
          <Link to="/auth?next=%2Fassistant" className="btn-primary mt-6 w-full">
            {t("assistant.auth.login")}
          </Link>
        </div>
      </div>
    );
  }

  if (settingsQuery.isLoading) {
    return (
      <div className="-mb-20 flex h-[calc(100dvh-7rem)] items-center justify-center lg:mb-0 lg:h-dvh">
        <Loader2 className="animate-spin text-stone" size={22} />
      </div>
    );
  }

  if (!configured) {
    return (
      <div className="-mb-20 h-[calc(100dvh-7rem)] overflow-y-auto bg-cream lg:mb-0 lg:h-dvh">
        <div className="mx-auto w-full max-w-xl px-5 py-8 sm:py-14">
          <div className="text-center">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-[22px] bg-ink text-paper">
              <KeyRound size={28} strokeWidth={1.5} />
            </span>
            <h1 className="display mt-5 text-[25px] font-medium tracking-tight">
              {t("assistant.setup.titlePrefix")}
              <span className="text-ink-soft">{t("assistant.setup.titleHighlight")}</span>
            </h1>
            <p className="mx-auto mt-3 max-w-md text-[13px] leading-relaxed text-stone">
              {t("assistant.setup.description")}
            </p>
          </div>

          <div className="surface mt-6 p-5 sm:p-6">
            <AIAssistantSettingsForm
              settings={settings}
              onSaved={(next) => {
                queryClient.setQueryData(["assistant", "settings"], { settings: next });
                toast(t("assistant.setup.enabledToast"));
              }}
            />
          </div>

          <p className="mt-4 text-center text-[10.5px] leading-relaxed text-stone">
            {t("assistant.setup.note")}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="-mb-20 flex h-[calc(100dvh-7rem)] w-full overflow-hidden bg-paper lg:mb-0 lg:h-dvh">
      {/* 桌面端会话侧栏 */}
      <aside className="hidden w-[288px] shrink-0 border-r border-line/80 bg-cream md:flex">
        <SidebarContent
          items={list}
          userId={userId}
          activeId={activeId}
          loading={conversations.isLoading}
          providerLabel={providerLabel}
          keyHint={settings?.keyHint ?? ""}
          onNewChat={newChat}
          onDelete={removeConversation}
          onTogglePin={togglePin}
          onRename={setRenameTarget}
          onShare={copyShareLink}
          onUnshare={stopSharing}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </aside>

      {/* 移动端会话抽屉 */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[70] md:hidden">
          <div
            className="absolute inset-0 bg-ink/40 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
            role="presentation"
          />
          <div className="absolute inset-y-0 left-0 flex w-[300px] flex-col bg-cream shadow-2xl">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="absolute right-3 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-lg text-stone hover:bg-cream"
              aria-label={t("layout.close")}
            >
              <X size={18} />
            </button>
            <SidebarContent
              items={list}
              userId={userId}
              activeId={activeId}
              loading={conversations.isLoading}
              providerLabel={providerLabel}
              keyHint={settings?.keyHint ?? ""}
              onNewChat={newChat}
              onDelete={removeConversation}
              onTogglePin={togglePin}
              onRename={setRenameTarget}
              onShare={copyShareLink}
              onUnshare={stopSharing}
              onOpenSettings={() => {
                setDrawerOpen(false);
                setSettingsOpen(true);
              }}
              onNavigate={() => setDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* 主对话区 */}
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="group flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line bg-paper/90 px-3 backdrop-blur sm:px-5">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-soft hover:bg-cream md:hidden"
              aria-label={t("assistant.header.openHistoryAria")}
            >
              <Menu size={20} />
            </button>
            <div className="min-w-0 flex-1">
              <MarqueeText
                text={activeConversation?.title || t("assistant.header.newChat")}
                className="text-[14px] font-semibold"
              />
              <p className="flex items-center gap-1.5 text-[10.5px] text-stone">
                <span className="h-1.5 w-1.5 rounded-full bg-ink" />
                {t("assistant.header.permissionNote", { provider: providerLabel })}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              to="/ai"
              className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-stone transition hover:bg-cream hover:text-ink sm:flex"
            >
              <Sparkles size={14} /> {t("nav.aiGuide")}
            </Link>
            {activeConversation && (
              <ConversationMenu
                conv={activeConversation}
                onTogglePin={togglePin}
                onRename={setRenameTarget}
                onShare={copyShareLink}
                onUnshare={stopSharing}
                onDelete={removeConversation}
              />
            )}
          </div>
        </header>

        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          {showWelcome ? (
            <Welcome onPick={useSuggestion} />
          ) : (
            <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
              {loadingMessages && messages.length === 0 ? (
                <div className="flex items-center justify-center py-16 text-stone">
                  <Loader2 className="animate-spin" size={20} />
                </div>
              ) : (
                <div className="space-y-6">
                  {messages.map((message) => (
                    <AssistantMessageRow
                      key={message.id}
                      message={message}
                      animate={message.id === typedMessageId}
                      onTyped={finishTyping}
                      onReveal={followTyping}
                    />
                  ))}
                  {pending && <ThinkingRow seconds={thinkingSeconds} />}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-line bg-paper/95 px-3 py-3 backdrop-blur">
          <div className="mx-auto w-full max-w-3xl">
            <div className="flex items-end gap-2 rounded-2xl border border-line bg-paper px-3 py-2 shadow-sm transition focus-within:border-stone/70">
              <textarea
                ref={textareaRef}
                value={input}
                rows={1}
                onChange={(event) => {
                  setInput(event.target.value);
                  resizeTextarea();
                }}
                onKeyDown={handleKeyDown}
                placeholder={t("assistant.input.placeholder")}
                className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent px-0.5 py-1.5 text-[14.5px] leading-relaxed text-ink outline-none placeholder:text-stone/70"
              />
              <button
                type="button"
                onClick={() => void send()}
                disabled={!input.trim() || pending || sendBusy}
                className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink text-paper transition hover:opacity-90 disabled:bg-mist disabled:text-stone"
                aria-label={t("assistant.input.sendAria")}
              >
                {pending || sendBusy ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <ArrowUp size={17} />
                )}
              </button>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1 px-1 text-[10.5px] text-stone">
              <span>{t("assistant.input.hintEnter")}</span>
              <span>{t("assistant.input.disclaimer")}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 模型配置弹窗 */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/40 backdrop-blur-sm sm:items-center sm:p-5"
          role="presentation"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="max-h-[88dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-paper p-5 shadow-2xl sm:rounded-2xl sm:p-6"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="display text-[17px] font-medium">{t("assistant.settings.title")}</h2>
                <p className="mt-0.5 text-[11px] text-stone">
                  {t("assistant.settings.subtitle")}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-stone transition hover:bg-cream"
                aria-label={t("layout.close")}
              >
                <X size={18} />
              </button>
            </div>
            <AIAssistantSettingsForm
              settings={settings}
              onSaved={(next) => {
                queryClient.setQueryData(["assistant", "settings"], { settings: next });
                void queryClient.invalidateQueries({ queryKey: ["assistant", "conversations"] });
                toast(t("assistant.settings.updatedToast"));
                setSettingsOpen(false);
              }}
              onCancel={() => setSettingsOpen(false)}
              onDeleted={() => {
                queryClient.setQueryData(["assistant", "settings"], {
                  settings: { ...settings, configured: false, keyHint: "" },
                });
                void queryClient.invalidateQueries({ queryKey: ["assistant", "settings"] });
                setSettingsOpen(false);
              }}
            />
          </div>
        </div>
      )}

      {renameTarget && (
        <RenameDialog
          conv={renameTarget}
          onClose={() => setRenameTarget(null)}
          onSubmit={async (title) => {
            await renameConversation(renameTarget, title);
            setRenameTarget(null);
          }}
        />
      )}
    </div>
  );
}

type ConversationActions = {
  items: AIAssistantConversation[];
  userId: string;
  activeId: string;
  loading: boolean;
  providerLabel: string;
  keyHint: string;
  onNewChat: () => void;
  onDelete: (conv: AIAssistantConversation) => void;
  onTogglePin: (conv: AIAssistantConversation) => void;
  onRename: (conv: AIAssistantConversation) => void;
  onShare: (conv: AIAssistantConversation) => void;
  onUnshare: (conv: AIAssistantConversation) => void;
  onOpenSettings: () => void;
  onNavigate?: () => void;
};

const GROUP_ORDER = [
  "assistant.group.today",
  "assistant.group.last7Days",
  "assistant.group.earlier",
] as const;

type GroupKey = (typeof GROUP_ORDER)[number];

/** 置顶的会话单独一组，其余按最后更新时间分成「今天 / 最近 7 天 / 更早」。 */
function groupConversations(items: AIAssistantConversation[], t: Translate) {
  const pinned = items.filter((item) => item.pinned);
  const buckets = new Map<GroupKey, AIAssistantConversation[]>();
  for (const item of items) {
    if (item.pinned) continue;
    const label = conversationGroup(item.updatedAt);
    const bucket = buckets.get(label) ?? [];
    bucket.push(item);
    buckets.set(label, bucket);
  }
  const sections: { key: string; label: string; items: AIAssistantConversation[] }[] =
    pinned.length > 0 ? [{ key: "pinned", label: t("assistant.group.pinned"), items: pinned }] : [];
  for (const label of GROUP_ORDER) {
    const bucket = buckets.get(label);
    if (bucket?.length) sections.push({ key: label, label: t(label), items: bucket });
  }
  return sections;
}

function conversationGroup(iso: string): GroupKey {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return "assistant.group.earlier";
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (time >= startOfToday) return "assistant.group.today";
  if (time >= startOfToday - 6 * 24 * 60 * 60 * 1000) return "assistant.group.last7Days";
  return "assistant.group.earlier";
}

/** 侧栏空间有限，用「刚刚 / 12分 / 3时 / 2天 / 11/03」的紧凑写法。 */
function shortTimeAgo(iso: string, t: Translate) {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.max(0, Math.floor((Date.now() - then) / 60000));
  if (minutes < 1) return t("assistant.time.justNow");
  if (minutes < 60) return t("assistant.time.minutesShort", { minutes });
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t("assistant.time.hoursShort", { hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return t("assistant.time.daysShort", { days });
  const date = new Date(then);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function SidebarContent({
  items,
  userId,
  activeId,
  loading,
  providerLabel,
  keyHint,
  onNewChat,
  onDelete,
  onTogglePin,
  onRename,
  onShare,
  onUnshare,
  onOpenSettings,
  onNavigate,
}: ConversationActions) {
  const { t } = useLocale();
  const [query, setQuery] = useState("");
  const keyword = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      keyword
        ? items.filter(
            (item) =>
              item.title.toLowerCase().includes(keyword) ||
              (item.preview ?? "").toLowerCase().includes(keyword),
          )
        : items,
    [items, keyword],
  );
  // 搜索时不再分组，结果少时平铺更容易扫读。
  const sections = useMemo(
    () =>
      keyword
        ? filtered.length > 0
          ? [
              {
                key: "search",
                label: t("assistant.search.resultsLabel", { count: filtered.length }),
                items: filtered,
              },
            ]
          : []
        : groupConversations(filtered, t),
    [filtered, keyword, t],
  );

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-5">
        <span className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-ink text-paper">
          <Sparkles size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="display truncate text-[15px] font-medium tracking-tight">
            {t("nav.aiAssistant")}
          </p>
          <span className="mt-0.5 inline-flex max-w-full items-center gap-1 rounded-full bg-mist px-1.5 py-[1px] text-[9.5px] font-medium text-ink-soft">
            <span className="h-1 w-1 shrink-0 rounded-full bg-ink" />
            <span className="truncate">{providerLabel}</span>
          </span>
        </div>
      </div>

      <div className="px-3 pb-1">
        <button
          type="button"
          onClick={onNewChat}
          className="group/new flex w-full items-center justify-center gap-1.5 rounded-xl bg-ink px-3 py-2.5 text-[13px] font-semibold text-paper shadow-sm transition hover:shadow-md hover:brightness-105 active:scale-[0.99]"
        >
          <Plus size={15} className="transition group-hover/new:rotate-90" />
          {t("assistant.sidebar.newChat")}
        </button>
      </div>

      <div className="px-3 pb-1 pt-2">
        <div className="relative">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-stone/60"
          />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setQuery("");
            }}
            type="text"
            placeholder={t("assistant.sidebar.searchPlaceholder")}
            aria-label={t("assistant.sidebar.searchAria")}
            className="w-full rounded-lg border border-transparent bg-mist/50 py-1.5 pl-7 pr-7 text-[11.5px] text-ink outline-none transition placeholder:text-stone/60 focus:border-line focus:bg-paper"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-md text-stone/70 transition hover:bg-mist hover:text-ink"
              aria-label={t("assistant.sidebar.clearSearchAria")}
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3 pt-1">
        {loading ? (
          <div className="space-y-1.5 pt-2">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="flex items-center gap-2.5 rounded-xl px-1.5 py-2">
                <span className="h-7 w-7 shrink-0 animate-pulse rounded-[9px] bg-mist" />
                <span className="flex-1 space-y-1.5">
                  <span className="block h-2 w-3/4 animate-pulse rounded-full bg-mist" />
                  <span className="block h-1.5 w-1/2 animate-pulse rounded-full bg-mist/70" />
                </span>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center px-5 py-10 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-mist text-ink-soft">
              <MessageSquare size={19} />
            </span>
            <p className="mt-3 text-[12.5px] font-medium text-ink-soft">
              {t("assistant.sidebar.emptyTitle")}
            </p>
            <p className="mt-1 max-w-[170px] text-[11px] leading-relaxed text-stone">
              {t("assistant.sidebar.emptyDescription")}
            </p>
          </div>
        ) : keyword && filtered.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-[11.5px] text-stone">{t("assistant.sidebar.noResults")}</p>
            <button
              type="button"
              onClick={() => setQuery("")}
              className="mt-2 text-[11px] font-medium text-ink-soft transition hover:underline"
            >
              {t("assistant.sidebar.clearSearch")}
            </button>
          </div>
        ) : (
          sections.map((section) => (
            <div key={section.key} className="mb-1">
              <div className="flex items-center gap-2 px-2.5 pb-1.5 pt-4">
                <span className="shrink-0 text-[9.5px] font-medium tracking-[0.02em] text-stone/70">
                  {section.label}
                </span>
                <span className="h-px flex-1 bg-gradient-to-r from-line/80 to-transparent" />
              </div>
              <div className="space-y-0.5">
                {section.items.map((conv) => (
                  <ConversationRow
                    key={conv.id}
                    conv={conv}
                    userId={userId}
                    active={conv.id === activeId}
                    onDelete={onDelete}
                    onTogglePin={onTogglePin}
                    onRename={onRename}
                    onShare={onShare}
                    onUnshare={onUnshare}
                    onNavigate={onNavigate}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </div>

      <div className="mx-3 mb-3 overflow-hidden rounded-xl border border-line/70 bg-paper/70">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition hover:bg-paper"
          title={t("assistant.sidebar.openSettingsTitle")}
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-mist text-ink-soft">
            <KeyRound size={12} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[10px] font-semibold text-ink-soft">
              {t("assistant.sidebar.modelSettings")}
            </span>
            <span className="mt-0.5 block truncate text-[9px] text-stone/70">
              {keyHint
                ? `${providerLabel} · ${keyHint}`
                : t("assistant.sidebar.usingConfigured")}
            </span>
          </span>
          <ChevronRight size={13} className="shrink-0 text-stone/50" />
        </button>
        <p className="flex items-center gap-1 border-t border-line/60 px-3 py-1.5 text-[8.5px] text-stone/60">
          <ShieldCheck size={10} className="shrink-0 text-ink-soft" />
          {t("assistant.sidebar.permissionNote")}
        </p>
      </div>
    </div>
  );
}

/** 对话头部右上角的操作菜单，与侧栏会话的「...」保持同一套能力。 */
function ConversationMenu({
  conv,
  onTogglePin,
  onRename,
  onShare,
  onUnshare,
  onDelete,
}: {
  conv: AIAssistantConversation;
  onTogglePin: (conv: AIAssistantConversation) => void;
  onRename: (conv: AIAssistantConversation) => void;
  onShare: (conv: AIAssistantConversation) => void;
  onUnshare: (conv: AIAssistantConversation) => void;
  onDelete: (conv: AIAssistantConversation) => void;
}) {
  const { t } = useLocale();
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuPos) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || menuButtonRef.current?.contains(target)) return;
      setMenuPos(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuPos(null);
    };
    const close = () => setMenuPos(null);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [menuPos]);

  function openMenu() {
    const rect = menuButtonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 176;
    const height = conv.shared ? 220 : 184;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const top =
      rect.bottom + 6 + height > window.innerHeight ? rect.top - height - 6 : rect.bottom + 6;
    setMenuPos({ top: Math.max(8, top), left });
  }

  function run(action: (conv: AIAssistantConversation) => void) {
    setMenuPos(null);
    action(conv);
  }

  return (
    <>
      <button
        ref={menuButtonRef}
        type="button"
        onClick={() => (menuPos ? setMenuPos(null) : openMenu())}
        className={cn(
          "flex h-8 w-8 items-center justify-center rounded-lg transition",
          menuPos
            ? "bg-cream text-ink"
            : "text-stone hover:bg-cream hover:text-ink",
        )}
        aria-label={t("assistant.menu.aria", { title: conv.title })}
        aria-expanded={menuPos !== null}
      >
        <MoreHorizontal size={18} />
      </button>

      {menuPos &&
        createPortal(
          // header 上的 backdrop-blur 会创建 fixed 定位的包含块，菜单必须挂到 body 才会按视口坐标显示。
          <div
            ref={menuRef}
            style={{ top: menuPos.top, left: menuPos.left }}
            className="fixed z-[85] w-44 rounded-xl border border-line bg-paper p-1 shadow-xl"
            role="menu"
          >
            <MenuItem
              icon={conv.pinned ? PinOff : Pin}
              label={t(conv.pinned ? "assistant.menu.unpin" : "assistant.menu.pin")}
              onClick={() => run(onTogglePin)}
            />
            <MenuItem icon={Pencil} label={t("assistant.menu.rename")} onClick={() => run(onRename)} />
            <MenuItem
              icon={Link2}
              label={t("assistant.menu.copyShareLink")}
              onClick={() => run(onShare)}
            />
            {conv.shared && (
              <MenuItem
                icon={Link2Off}
                label={t("assistant.menu.stopSharing")}
                onClick={() => run(onUnshare)}
              />
            )}
            <div className="my-1 h-px bg-line" />
            <MenuItem
              icon={Trash2}
              label={t("assistant.menu.delete")}
              danger
              onClick={() => run(onDelete)}
            />
          </div>,
          document.body,
        )}
    </>
  );
}

/**
 * 会话标题：静止时超长显示省略号；hover 所在卡片 / 头部时，
 * 无论长短都立即切换为完整标题循环滚动，滚动过程中不显示省略号。
 */
function MarqueeText({ text, className }: { text: string; className?: string }) {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const [overflowing, setOverflowing] = useState(false);
  const duration = Math.min(30, Math.max(4, Math.round(text.length / 3)));

  // 量出「完整标题」与容器宽度的真实差值。探针是绝对定位、宽度 max-content，
  // 所以无论 hover 状态如何都不影响测量结果。
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let cancelled = false;
    const measure = () => {
      const probe = wrap.querySelector<HTMLElement>("[data-marquee-probe]");
      const available = wrap.clientWidth;
      if (!probe || available === 0) return;
      setOverflowing(probe.getBoundingClientRect().width > available + 1);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(wrap);
    // 字体加载后文字宽度可能变化，补测一次。
    void document.fonts?.ready.then(() => {
      if (!cancelled) measure();
    });
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [text]);

  return (
    <span ref={wrapRef} className={cn("relative block min-w-0 overflow-hidden", className)}>
      <span
        data-marquee-probe
        aria-hidden
        className="pointer-events-none invisible absolute left-0 top-0 w-max whitespace-nowrap"
      >
        {text}
      </span>
      <span className={cn("block truncate", overflowing && "group-hover:hidden")}>{text}</span>
      {overflowing && (
        <span
          className="hover-marquee-track hidden group-hover:inline-flex"
          style={{ animationDuration: `${duration}s` }}
        >
          <span className="pr-6">{text}</span>
          <span aria-hidden className="pr-6">
            {text}
          </span>
        </span>
      )}
    </span>
  );
}

function ConversationRow({
  conv,
  userId,
  active,
  onDelete,
  onTogglePin,
  onRename,
  onShare,
  onUnshare,
  onNavigate,
}: {
  conv: AIAssistantConversation;
  userId: string;
  active: boolean;
  onDelete: (conv: AIAssistantConversation) => void;
  onTogglePin: (conv: AIAssistantConversation) => void;
  onRename: (conv: AIAssistantConversation) => void;
  onShare: (conv: AIAssistantConversation) => void;
  onUnshare: (conv: AIAssistantConversation) => void;
  onNavigate?: () => void;
}) {
  // 每个会话单独订阅自己的运行状态：哪段对话还在等 AI，侧栏一眼就能看到。
  const runtime = useAssistantRuntime(userId, conv.id);
  const { t } = useLocale();
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuPos) return;
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || menuButtonRef.current?.contains(target)) return;
      setMenuPos(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuPos(null);
    };
    const close = () => setMenuPos(null);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    // 侧栏滚动时菜单会错位，直接收起（capture 才能收到内部滚动容器的滚动）。
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [menuPos]);

  function openMenu() {
    const rect = menuButtonRef.current?.getBoundingClientRect();
    if (!rect) return;
    // 菜单渲染为 fixed 定位，避免被可滚动的侧栏裁掉。
    const width = 176;
    const height = conv.shared ? 220 : 184;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const top =
      rect.bottom + 6 + height > window.innerHeight ? rect.top - height - 6 : rect.bottom + 6;
    setMenuPos({ top: Math.max(8, top), left });
  }

  function run(action: (conv: AIAssistantConversation) => void) {
    setMenuPos(null);
    action(conv);
  }

  const preview = runtime.pending
    ? t("assistant.row.processing")
    : conv.preview?.replace(/\s+/g, " ").trim() || t("assistant.row.noMessages");

  return (
    <div
      className={cn(
        "group relative flex items-center rounded-xl transition-all",
        active
          ? "bg-paper shadow-[0_1px_3px_rgba(0,0,0,0.06)] ring-1 ring-ink/20"
          : "hover:bg-paper",
      )}
    >
      <Link
        to={`/assistant/${conv.id}`}
        onClick={onNavigate}
        className="flex min-w-0 flex-1 items-center gap-2.5 py-2 pl-2 pr-1"
      >
        <span
          className={cn(
            "flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] transition",
            active
              ? "bg-ink text-paper"
              : "bg-mist/70 text-stone group-hover:text-ink-soft",
          )}
        >
          <MessageSquare size={13} strokeWidth={1.5} />
        </span>
        <span className="min-w-0 flex-1">
          <MarqueeText
            text={conv.title}
            className={cn(
              "text-[12.5px] leading-5",
              active ? "font-semibold text-ink" : "font-medium text-ink-soft",
            )}
          />
          <span
            className={cn(
              "mt-0.5 block truncate text-[10.5px] leading-4",
              runtime.pending ? "text-ink-soft" : "text-stone/75",
            )}
          >
            {preview}
          </span>
        </span>
      </Link>
      <div className="relative mr-1 flex h-7 w-7 shrink-0 items-center justify-center">
        {runtime.pending ? (
          <Loader2
            size={12}
            className="animate-spin text-ink-soft"
            aria-label={t("assistant.row.processingAria")}
          />
        ) : (
          <span
            title={timeAgo(conv.updatedAt)}
            className={cn(
              "text-[9px] tabular-nums text-stone/55 transition group-hover:opacity-0 group-focus-within:opacity-0",
              (menuPos || active) && "opacity-0",
            )}
          >
            {shortTimeAgo(conv.updatedAt, t)}
          </span>
        )}
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => (menuPos ? setMenuPos(null) : openMenu())}
          className={cn(
            "absolute inset-0 flex items-center justify-center rounded-lg text-stone transition hover:bg-mist hover:text-ink",
            menuPos || active
              ? "opacity-100"
              : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
          )}
          aria-label={t("assistant.menu.aria", { title: conv.title })}
          aria-expanded={menuPos !== null}
        >
          <MoreHorizontal size={15} />
        </button>
      </div>

      {menuPos && (
        <div
          ref={menuRef}
          style={{ top: menuPos.top, left: menuPos.left }}
          className="fixed z-[85] w-44 rounded-xl border border-line bg-paper p-1 shadow-xl"
          role="menu"
        >
          <MenuItem
            icon={conv.pinned ? PinOff : Pin}
            label={t(conv.pinned ? "assistant.menu.unpin" : "assistant.menu.pin")}
            onClick={() => run(onTogglePin)}
          />
          <MenuItem icon={Pencil} label={t("assistant.menu.rename")} onClick={() => run(onRename)} />
          <MenuItem
            icon={Link2}
            label={t("assistant.menu.copyShareLink")}
            onClick={() => run(onShare)}
          />
          {conv.shared && (
            <MenuItem
              icon={Link2Off}
              label={t("assistant.menu.stopSharing")}
              onClick={() => run(onUnshare)}
            />
          )}
          <div className="my-1 h-px bg-line" />
          <MenuItem
            icon={Trash2}
            label={t("assistant.menu.delete")}
            danger
            onClick={() => run(onDelete)}
          />
        </div>
      )}
    </div>
  );
}

function MenuItem({
  icon: Icon,
  label,
  onClick,
  danger,
}: {
  icon: typeof Pin;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition",
        danger ? "text-like hover:bg-like/5" : "text-ink-soft hover:bg-cream hover:text-ink",
      )}
    >
      <Icon size={14} />
      {label}
    </button>
  );
}

function RenameDialog({
  conv,
  onClose,
  onSubmit,
}: {
  conv: AIAssistantConversation;
  onClose: () => void;
  onSubmit: (title: string) => Promise<void>;
}) {
  const { t } = useLocale();
  const [value, setValue] = useState(conv.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
    return () => window.clearTimeout(timer);
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = value.trim();
    if (!title) {
      setError(t("assistant.rename.emptyError"));
      return;
    }
    if (title === conv.title) {
      onClose();
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSubmit(title);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("assistant.rename.failed"));
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[86] flex items-end justify-center bg-ink/40 backdrop-blur-sm sm:items-center sm:p-5"
      role="presentation"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={submit}
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-sm rounded-t-3xl bg-paper p-5 shadow-2xl sm:rounded-2xl"
      >
        <h2 className="display text-[16px] font-medium">{t("assistant.rename.title")}</h2>
        <p className="mt-1 text-[11px] text-stone">{t("assistant.rename.description")}</p>
        <input
          ref={inputRef}
          value={value}
          maxLength={60}
          onChange={(event) => {
            setValue(event.target.value);
            setError("");
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !busy) onClose();
          }}
          className="mt-4 w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-[13.5px] text-ink outline-none transition focus:border-stone/70"
          aria-label={t("assistant.rename.inputAria")}
        />
        <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-stone">
          <span className={error ? "text-like" : undefined}>
            {error || t("assistant.rename.limitHint")}
          </span>
          <span>{value.length}/60</span>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] text-ink-soft transition hover:bg-cream disabled:opacity-60"
          >
            {t("assistant.rename.cancel")}
          </button>
          <button type="submit" disabled={busy || !value.trim()} className="btn-primary btn-sm">
            {busy ? t("assistant.rename.saving") : t("assistant.rename.save")}
          </button>
        </div>
      </form>
    </div>
  );
}

/** 复制到剪贴板。非安全上下文（例如用 IP 访问的 http 页面）退回到 execCommand。 */
async function copyText(text: string) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const element = document.createElement("textarea");
  element.value = text;
  element.setAttribute("readonly", "");
  element.style.position = "fixed";
  element.style.top = "-1000px";
  document.body.appendChild(element);
  element.select();
  try {
    if (!document.execCommand("copy")) {
      throw new Error(translate(getStoredLocale(), "assistant.copy.failed"));
    }
  } finally {
    element.remove();
  }
}

function Welcome({ onPick }: { onPick: (prompt: string) => void }) {
  const { t } = useLocale();
  return (
    <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center px-5 py-10 sm:px-8">
      <div className="text-center">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-[22px] bg-ink text-paper">
          <Bot size={30} strokeWidth={1.5} />
        </span>
        <h1 className="display mt-6 text-[26px] font-medium tracking-tight sm:text-[30px]">
          {t("assistant.welcome.titlePrefix")}
          <span className="text-ink-soft">{t("assistant.welcome.titleHighlight")}</span>
        </h1>
        <p className="mx-auto mt-3 max-w-lg text-[13.5px] leading-relaxed text-stone">
          {t("assistant.welcome.description")}
        </p>
      </div>

      <div className="mt-8 grid gap-2.5 sm:grid-cols-2">
        {CAPABILITIES.map((cap) => {
          const Icon = cap.icon;
          return (
            <button
              key={cap.titleKey}
              type="button"
              onClick={() => onPick(t(cap.promptKey))}
              className="group flex items-start gap-3 rounded-2xl border border-line bg-paper p-4 text-left transition hover:-translate-y-0.5 hover:border-stone/40 hover:shadow-sm"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cream text-ink-soft transition group-hover:bg-mist group-hover:text-ink-soft">
                <Icon size={17} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-ink">
                  {t(cap.titleKey)}
                </span>
                <span className="mt-0.5 block text-[11.5px] leading-relaxed text-stone">
                  {t(cap.hintKey)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {SUGGESTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.labelKey}
              type="button"
              onClick={() => onPick(t(item.promptKey))}
              className="flex items-center gap-1.5 rounded-full border border-line bg-paper px-3 py-1.5 text-[11.5px] text-ink-soft transition hover:border-ink/25 hover:bg-mist hover:text-ink-soft"
            >
              <Icon size={13} /> {t(item.labelKey)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ThinkingRow({ seconds }: { seconds: number }) {
  const { t } = useLocale();
  const stage = thinkingStage(seconds);
  return (
    <div className="flex gap-2.5 sm:gap-3">
      <span className="thinking-ring mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ink text-paper">
        <Sparkles size={15} className="animate-pulse" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="inline-flex max-w-full flex-col gap-2 rounded-2xl rounded-tl-md bg-cream/70 px-4 py-3">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="flex items-center gap-1" aria-hidden>
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone [animation-delay:-0.3s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone [animation-delay:-0.15s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-stone" />
            </span>
            <span
              key={stage}
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="thinking-line font-medium text-stone"
            >
              <span className="thinking-shimmer">{t(THINKING_STAGES[stage])}…</span>
            </span>
            <span className="tabular-nums text-[10.5px] text-stone/55" aria-hidden>
              {seconds}s
            </span>
          </div>
          <div className="space-y-1.5" aria-hidden>
            <span className="thinking-bar block h-2 w-[86%] rounded-full bg-mist" />
            <span className="thinking-bar block h-2 w-[58%] rounded-full bg-mist [animation-delay:0.25s]" />
          </div>
        </div>
      </div>
    </div>
  );
}

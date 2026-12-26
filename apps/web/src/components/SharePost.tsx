import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2, Loader2, Search, Send, X } from "lucide-react";
import type { Conversation } from "@photrail/shared";
import { CITY_OPTIONS_EN } from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { SmartImage } from "@/components/SmartImage";
import { useToast } from "@/components/Toast";
import { useLocale, type Locale } from "@/i18n/LocaleContext";
import { conversationName } from "@/lib/chat";
import { cn } from "@/lib/utils";
import * as api from "@/api";

function localizeCity(locale: Locale, name: string): string {
  return locale === "en" ? CITY_OPTIONS_EN[name] ?? name : name;
}

export interface ShareTarget {
  id: string;
  title?: string;
  type?: string;
  city?: string;
  coverUrl?: string;
  /** 复制链接时使用的站内路径 */
  href?: string;
}

interface ShareContextValue {
  openShare: (target: ShareTarget) => void;
}

const ShareContext = createContext<ShareContextValue | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useSharePost(): ShareContextValue {
  const ctx = useContext(ShareContext);
  if (!ctx) throw new Error("useSharePost must be used inside SharePostProvider");
  return ctx;
}

export function SharePostProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { t } = useLocale();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [target, setTarget] = useState<ShareTarget | null>(null);

  const openShare = useCallback(
    (next: ShareTarget) => {
      if (!user) {
        toast(t("feed.loginToShare"), "info");
        navigate("/auth");
        return;
      }
      setTarget(next);
    },
    [user, toast, navigate, t],
  );

  const value = useMemo(() => ({ openShare }), [openShare]);

  return (
    <ShareContext.Provider value={value}>
      {children}
      <SharePostDialog target={target} onClose={() => setTarget(null)} />
    </ShareContext.Provider>
  );
}

const TYPE_LABEL_KEY = {
  photo: "feed.typeLabel.photo",
  video: "feed.typeLabel.video",
  text: "feed.typeLabel.text",
  guide: "feed.typeLabel.guide",
} as const;

function SharePostDialog({ target, onClose }: { target: ShareTarget | null; onClose: () => void }) {
  const { user } = useAuth();
  const { locale, t } = useLocale();
  const { toast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");
  const [busyId, setBusyId] = useState("");

  const conversations = useQuery({
    queryKey: ["chat", "conversations"],
    queryFn: api.fetchConversations,
    enabled: Boolean(target && user),
  });

  useEffect(() => {
    if (target) {
      setSearch("");
      setNote("");
      setBusyId("");
    }
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busyId) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [target, busyId, onClose]);

  const items = useMemo(() => {
    const list = conversations.data?.items ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((conversation) => {
      const name = conversationName(conversation, user?.id).toLowerCase();
      const username = conversation.otherUser?.username.toLowerCase() ?? "";
      return name.includes(q) || username.includes(q);
    });
  }, [conversations.data, search, user?.id]);

  if (!target) return null;

  async function sendTo(conversation: Conversation) {
    if (!target || busyId) return;
    setBusyId(conversation.id);
    try {
      const { message } = await api.sendMessage(conversation.id, {
        kind: "post",
        postId: target.id,
        body: note.trim() || undefined,
      });
      void queryClient.setQueryData<{ items: Conversation[] }>(["chat", "conversations"], (old) => {
        if (!old) return old;
        return {
          items: old.items.map((c) =>
            c.id === conversation.id
              ? { ...c, lastMessage: message, updatedAt: message.createdAt }
              : c,
          ),
        };
      });
      void queryClient.invalidateQueries({ queryKey: ["chat"] });
      toast(t("feed.share.sent", { name: conversationName(conversation, user?.id) }));
      onClose();
      navigate(`/messages/${conversation.id}`);
    } catch (err) {
      toast(err instanceof Error ? err.message : t("feed.share.failed"), "error");
      setBusyId("");
    }
  }

  async function copyLink() {
    if (!target) return;
    const href = target.href || `/posts/${target.id}`;
    const url = `${window.location.origin}${href}`;
    try {
      await navigator.clipboard.writeText(url);
      toast(t("feed.share.copied"));
    } catch {
      toast(url, "info");
    }
  }

  const labelKey = TYPE_LABEL_KEY[target.type as keyof typeof TYPE_LABEL_KEY] ?? "feed.typeLabel.generic";
  const label = t(labelKey);
  const targetCity = target.city ? localizeCity(locale, target.city) : "";

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/45 backdrop-blur-sm sm:items-center sm:p-6"
      role="presentation"
      onClick={() => {
        if (!busyId) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-post-title"
        className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-t-2xl border border-line bg-paper p-5 shadow-2xl sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="kicker flex items-center gap-1.5">
              <Send size={11} /> Share to Direct
            </p>
            <h2 id="share-post-title" className="display mt-1.5 text-lg font-medium">
              {t("feed.share.title")}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={Boolean(busyId)}
            className="flex h-8 w-8 items-center justify-center rounded-full text-stone transition hover:bg-cream hover:text-ink"
            aria-label={t("layout.close")}
          >
            <X size={17} />
          </button>
        </div>

        {/* 动态预览 */}
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-line bg-cream p-2.5">
          {target.coverUrl ? (
            <SmartImage
              src={target.coverUrl}
              alt={target.title || t("feed.typeLabel.generic")}
              seed={target.id}
              className="h-14 w-14 shrink-0 rounded-lg"
            />
          ) : (
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-mist text-[10px] font-semibold text-stone">
              {label}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-[10px] tracking-[0.02em] text-stone">
              {label}
              {targetCity ? ` · ${targetCity}` : ""}
            </p>
            <p className="mt-0.5 line-clamp-2 text-[13px] font-semibold leading-snug">
              {target.title || t("feed.share.previewFallback")}
            </p>
          </div>
        </div>

        <input
          value={note}
          onChange={(event) => setNote(event.target.value)}
          maxLength={500}
          placeholder={t("feed.share.notePlaceholder")}
          className="field mt-3"
        />

        <label className="mt-4 flex items-center gap-2 rounded-lg border border-line bg-cream px-3">
          <Search size={15} className="shrink-0 text-stone" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("feed.share.searchPlaceholder")}
            className="w-full bg-transparent py-2.5 text-sm outline-none placeholder:text-stone/70"
          />
        </label>

        <div className="mt-2 max-h-64 overflow-y-auto">
          {conversations.isLoading ? (
            <div className="flex items-center justify-center py-8 text-stone">
              <Loader2 size={18} className="animate-spin" />
            </div>
          ) : items.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-xs text-stone">
                {search.trim() ? t("feed.share.noMatch") : t("feed.share.noConversations")}
              </p>
              {!search.trim() && (
                <button
                  type="button"
                  className="btn-outline btn-sm mt-3"
                  onClick={() => {
                    onClose();
                    navigate("/messages");
                  }}
                >
                  {t("feed.share.goMessages")}
                </button>
              )}
            </div>
          ) : (
            <ul className="space-y-0.5">
              {items.map((conversation) => {
                const name = conversationName(conversation, user?.id);
                const peer = conversation.otherUser;
                return (
                  <li key={conversation.id}>
                    <button
                      type="button"
                      disabled={Boolean(busyId)}
                      onClick={() => void sendTo(conversation)}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-cream disabled:opacity-60",
                      )}
                    >
                      <Avatar name={name} src={peer?.avatarUrl} size="sm" ring={false} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold">{name}</span>
                        <span className="block truncate text-[11px] text-stone">
                          {peer ? `@${peer.username}` : t("feed.share.conversation")}
                        </span>
                      </span>
                      {busyId === conversation.id ? (
                        <Loader2 size={16} className="animate-spin text-ink-soft" />
                      ) : (
                        <Send size={16} className="text-stone" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
          <button type="button" onClick={() => void copyLink()} className="btn-ghost btn-sm">
            <Link2 size={14} />
            {t("feed.share.copyLink")}
          </button>
          <p className="text-[10px] text-stone">{t("feed.share.sendHint")}</p>
        </div>
      </div>
    </div>
  );
}

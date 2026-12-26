import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Search, X } from "lucide-react";
import type { PublicUser } from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { useToast } from "@/components/Toast";
import { useLocale } from "@/i18n/LocaleContext";
import { cn } from "@/lib/utils";
import * as api from "@/api";

export type FollowListMode = "followers" | "following";

interface FollowListDialogProps {
  open: boolean;
  mode: FollowListMode;
  username: string;
  onClose: () => void;
}

/** IG 风格的关注者 / 正在关注列表弹框。 */
export function FollowListDialog({ open, mode, username, onClose }: FollowListDialogProps) {
  const { t } = useLocale();
  const { user: me } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [query, setQuery] = useState("");

  const list = useQuery({
    queryKey: ["follow-list", username, mode],
    queryFn: () => (mode === "followers" ? api.fetchFollowers(username) : api.fetchFollowing(username)),
    enabled: open && Boolean(username),
    // 打开期间取关后仍保留当前行，不因焦点/重连自动刷新列表；下次打开才重新查询。
    refetchOnWindowFocus: false,
  });

  const toggle = useMutation({
    mutationFn: (target: string) => api.toggleFollow(target),
    onSuccess: (res, target) => {
      // 只就地切换这一行的状态，不重新请求列表：
      // 在「关注」列表里取关后，用户仍留在当前弹框里，下次打开才会按最新关注列表查询。
      queryClient.setQueryData<{ items: PublicUser[] }>(
        ["follow-list", username, mode],
        (prev) =>
          prev
            ? {
                ...prev,
                items: prev.items.map((user) =>
                  user.username === target ? { ...user, isFollowing: res.following } : user,
                ),
              }
            : prev,
      );
      void queryClient.invalidateQueries({ queryKey: ["profile", target] });
      void queryClient.invalidateQueries({ queryKey: ["profile", username] });
    },
    onError: (err) => toast(err instanceof Error ? err.message : t("profile.actionFailed"), "error"),
  });

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const items: PublicUser[] = list.data?.items ?? [];
  const keyword = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      keyword
        ? items.filter(
            (user) =>
              user.username.toLowerCase().includes(keyword) ||
              user.displayName.toLowerCase().includes(keyword),
          )
        : items,
    [items, keyword],
  );
  const title =
    mode === "followers" ? t("profile.stats.followers") : t("profile.stats.following");

  if (!open) return null;

  function onFollow(user: PublicUser) {
    if (!me) {
      toast(t("profile.follow.loginRequired"), "info");
      return;
    }
    toggle.mutate(user.username);
  }

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/45 backdrop-blur-sm sm:items-center sm:p-6"
      role="presentation"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="follow-list-title"
        className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-line bg-paper shadow-2xl sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center justify-between border-b border-line px-3 py-2.5">
          <span className="w-8" aria-hidden />
          <h2 id="follow-list-title" className="text-[14px] font-semibold">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-full text-stone transition hover:bg-cream hover:text-ink"
            aria-label={t("profile.close")}
          >
            <X size={17} />
          </button>
        </header>

        <label className="mx-3 mt-2.5 flex shrink-0 items-center gap-2 rounded-lg border border-line bg-cream px-3">
          <Search size={15} className="shrink-0 text-stone" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("profile.followList.searchPlaceholder")}
            aria-label={t("profile.followList.searchAria")}
            className="w-full bg-transparent py-2 text-sm outline-none placeholder:text-stone/70"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("profile.followList.clearSearch")}
              className="shrink-0 text-stone transition hover:text-ink"
            >
              <X size={14} />
            </button>
          )}
        </label>

        <div className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {list.isLoading ? (
            <div className="flex items-center justify-center py-16 text-stone">
              <Loader2 size={18} className="animate-spin" />
            </div>
          ) : list.isError ? (
            <p className="py-16 text-center text-xs text-stone">
              {list.error instanceof api.ApiError && list.error.status === 403
                ? t("profile.followListsPrivate")
                : t("profile.followList.loadFailed")}
            </p>
          ) : items.length === 0 ? (
            <p className="py-16 text-center text-xs text-stone">
              {mode === "followers"
                ? t("profile.followList.emptyFollowers")
                : t("profile.followList.emptyFollowing")}
            </p>
          ) : filtered.length === 0 ? (
            <p className="py-16 text-center text-xs text-stone">{t("profile.followList.noMatches")}</p>
          ) : (
            <ul className="py-1">
              {filtered.map((user) => {
                const isSelf = me?.username === user.username;
                const pending = toggle.isPending && toggle.variables === user.username;
                const genderText =
                  user.gender === "male"
                    ? t("gender.male")
                    : user.gender === "female"
                      ? t("gender.female")
                      : "";
                return (
                  <li key={user.id} className="flex items-center gap-3 px-3 py-2">
                    <Link
                      to={`/u/${user.username}`}
                      onClick={onClose}
                      className="flex min-w-0 flex-1 items-center gap-3"
                    >
                      <Avatar name={user.displayName} src={user.avatarUrl} size="md" ring={false} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold">{user.username}</span>
                        <span className="flex items-center gap-1 truncate text-[11px] text-stone">
                          {user.displayName}
                          {/* 名片展示性别；未设置时不占位。 */}
                          {genderText && (
                            <span className="shrink-0 rounded-full border border-line px-1.5 py-px text-[10px] text-ink-soft">
                              {genderText}
                            </span>
                          )}
                          {user.homeCity ? <span className="truncate"> · {user.homeCity}</span> : null}
                        </span>
                      </span>
                    </Link>

                    {!isSelf && (
                      <button
                        type="button"
                        onClick={() => onFollow(user)}
                        disabled={pending}
                        className={cn(
                          "btn-sm shrink-0",
                          user.isFollowing ? "btn-outline" : "btn-primary",
                          pending && "opacity-60",
                        )}
                      >
                        {user.isFollowing
                          ? t("profile.follow.following")
                          : t("profile.follow.follow")}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

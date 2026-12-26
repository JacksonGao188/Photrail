import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BadgeCheck,
  Bookmark,
  CalendarDays,
  ChevronRight,
  Footprints,
  Grid3X3,
  Loader2,
  MapPin,
  Settings2,
  Sparkles,
  UserPlus,
  UserCheck,
} from "lucide-react";
import type { Guide, Post } from "@photrail/shared";
import { findWatermarkTemplate } from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { localizedWatermarkTemplate, useLocale } from "@/i18n/LocaleContext";
import { Avatar } from "@/components/Avatar";
import { useConfirm } from "@/components/ConfirmDialog";
import { EditPostDialog } from "@/components/EditPostDialog";
import { FollowListDialog, type FollowListMode } from "@/components/FollowListDialog";
import { PostGrid } from "@/components/PostGrid";
import { GuideArtwork, PostManageActions, getGuidePoints } from "@/components/PostVisual";
import { Watermark } from "@/components/Watermark";
import { SmartImage } from "@/components/SmartImage";
import { useToast } from "@/components/Toast";
import { cn, filterClass, formatDate, gradientFor } from "@/lib/utils";
import { useInfiniteScroll } from "@/lib/useInfiniteScroll";
import * as api from "@/api";

type Tab = "posts" | "guides" | "saved";
type WorkRef = Pick<Post, "id" | "title" | "type" | "metadata">;

export function ProfilePage() {
  const { username = "" } = useParams();
  const { locale, t } = useLocale();
  const { user: me } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("posts");
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [editLoadingId, setEditLoadingId] = useState<string | null>(null);
  const [followList, setFollowList] = useState<FollowListMode | null>(null);
  const isMe = me?.username === username;

  const profile = useQuery({
    queryKey: ["profile", username],
    queryFn: () => api.fetchUser(username),
    enabled: Boolean(username),
  });
  const posts = useInfiniteQuery({
    queryKey: ["user-posts", username],
    queryFn: ({ pageParam }) =>
      api.fetchPosts({ username, cursor: pageParam, limit: 30 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor || undefined,
    enabled: Boolean(username),
  });
  const guides = useQuery({
    queryKey: ["user-guides", username],
    queryFn: () => api.fetchGuides({ username, limit: 20 }),
    enabled: Boolean(username),
  });
  const saved = useInfiniteQuery({
    queryKey: ["saved-posts", username],
    queryFn: ({ pageParam }) =>
      api.fetchPosts({ feed: "saved", cursor: pageParam, limit: 30 }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor || undefined,
    enabled: isMe && tab === "saved",
  });

  // 旅记 / 收藏都是游标分页：滚动到底部自动加载下一页。
  const activePosts = tab === "saved" ? saved : posts;
  const sentinelRef = useInfiniteScroll(
    () => void activePosts.fetchNextPage(),
    {
      enabled:
        (tab === "posts" || tab === "saved") &&
        activePosts.hasNextPage &&
        !activePosts.isFetchingNextPage,
    },
  );

  const follow = useMutation({
    mutationFn: () => api.toggleFollow(username),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ["profile", username] });
      toast(res.following ? t("profile.follow.followingToast") : t("profile.follow.unfollowedToast"));
    },
    onError: (err) => toast(err instanceof Error ? err.message : t("profile.actionFailed"), "error"),
  });

  const deleteWork = useMutation({
    mutationFn: (work: WorkRef) => api.deletePost(work.id),
    onSuccess: (_res, work) => {
      setEditingPost((current) => (current?.id === work.id ? null : current));
      invalidateWorkViews(work);
      toast(t("profile.delete.success"));
    },
    onError: (err) => toast(err instanceof Error ? err.message : t("profile.delete.failed"), "error"),
  });

  function invalidateWorkViews(work: WorkRef) {
    void queryClient.invalidateQueries({ queryKey: ["user-posts", username] });
    void queryClient.invalidateQueries({ queryKey: ["profile", username] });
    void queryClient.invalidateQueries({ queryKey: ["user-guides", username] });
    void queryClient.invalidateQueries({ queryKey: ["posts"] });
    void queryClient.invalidateQueries({ queryKey: ["guides"] });
    void queryClient.invalidateQueries({ queryKey: ["routes"] });
    void queryClient.invalidateQueries({ queryKey: ["post", work.id] });

    const guideId = work.metadata?.guideId;
    const routeId = work.metadata?.routeId;
    if (typeof guideId === "string") {
      void queryClient.invalidateQueries({ queryKey: ["guide", guideId] });
    }
    if (typeof routeId === "string") {
      void queryClient.invalidateQueries({ queryKey: ["route", routeId] });
    }
  }

  async function confirmDelete(work: WorkRef) {
    const linked = work.type === "guide" ? t("profile.delete.linkedGuide") : "";
    const label = work.title
      ? t("profile.delete.quotedTitle", { title: work.title })
      : t("profile.delete.thisPost");
    const ok = await confirm({
      title: t("profile.delete.confirmTitle", { label }),
      description: t("profile.delete.confirmDescription", { linked }),
      confirmText: t("profile.delete.confirm"),
      tone: "danger",
    });
    if (ok) deleteWork.mutate(work);
  }

  async function openGuideEdit(guide: Guide) {
    if (!guide.postId || editLoadingId) return;
    setEditLoadingId(guide.id || guide.postId);
    try {
      const { post } = await api.fetchPost(guide.postId);
      setEditingPost(post);
    } catch (err) {
      toast(err instanceof Error ? err.message : t("profile.loadWorkFailed"), "error");
    } finally {
      setEditLoadingId(null);
    }
  }

  if (profile.isLoading) {
    return (
      <div className="mx-auto w-full max-w-[935px] px-4 py-8 sm:px-6">
        <div className="flex items-center gap-6 sm:gap-12">
          <div className="skeleton h-24 w-24 shrink-0 rounded-full sm:h-[150px] sm:w-[150px]" />
          <div className="flex-1 space-y-3">
            <div className="skeleton h-6 w-40 rounded" />
            <div className="skeleton h-4 w-56 rounded" />
            <div className="skeleton h-4 w-32 rounded" />
          </div>
        </div>
        <div className="mt-8 grid grid-cols-3 gap-[3px] sm:gap-2">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="skeleton aspect-square" />
          ))}
        </div>
      </div>
    );
  }
  if (profile.isError || !profile.data) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <p className="display text-2xl font-medium">{t("profile.notFound")}</p>
        <Link to="/" className="btn-primary btn-sm mt-6">
          {t("profile.backHome")}
        </Link>
      </div>
    );
  }

  const p = profile.data.user;
  const counts = p.counts;
  // 性别只展示 male / female 对应的文案；未设置时为空串，不渲染任何占位。
  const genderText =
    p.gender === "male" ? t("gender.male") : p.gender === "female" ? t("gender.female") : "";
  // 本人始终可以查看；他人只有在开启了「公开粉丝与关注列表」后才可点开。
  const canViewFollowLists = isMe || Boolean(p.followListsPublic);
  const list =
    tab === "posts"
      ? (posts.data?.pages.flatMap((page) => page.items) ?? [])
      : tab === "saved"
        ? (saved.data?.pages.flatMap((page) => page.items) ?? [])
        : [];
  const watermarkPreview = posts.data?.pages
    .flatMap((page) => page.items)
    .flatMap((post) => post.media ?? [])
    .find((media) => media.kind === "image");

  const tabs: { id: Tab; label: string; icon: typeof Grid3X3 }[] = [
    { id: "posts", label: t("profile.tabs.posts"), icon: Grid3X3 },
    { id: "guides", label: t("profile.tabs.guides"), icon: Sparkles },
    ...(isMe ? [{ id: "saved" as Tab, label: t("profile.tabs.saved"), icon: Bookmark }] : []),
  ];

  return (
    <div className="mx-auto w-full max-w-[935px] px-4 pb-16 pt-2 sm:px-6 sm:pt-8">
      {/* 资料头部 */}
      <header className="flex items-start gap-5 sm:gap-12">
        <span className="shrink-0 rounded-full border border-line p-[3px]">
          {/* flex 而非 block：避免行内基线的下沿留白把圆撑高、让头像偏心 */}
          <span className="flex rounded-full border-[3px] border-cream">
            <Avatar name={p.displayName} src={p.avatarUrl} size="2xl" />
          </span>
        </span>

        <div className="min-w-0 flex-1 pt-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="truncate text-xl font-medium tracking-tight">{p.username}</h1>
            <BadgeCheck size={17} className="shrink-0 text-ink-soft" />
            <div className="flex flex-wrap items-center gap-2 sm:ml-1">
              {isMe ? (
                <>
                  <Link to="/settings" className="btn-outline btn-sm">
                    <Settings2 size={13} /> {t("profile.editProfile")}
                  </Link>
                  <Link to="/create" className="btn-primary btn-sm">
                    {t("profile.publish")}
                  </Link>
                  <Link to="/footprints" className="btn-outline btn-sm">
                    <Footprints size={13} /> {t("profile.myFootprints")}
                  </Link>
                </>
              ) : (
                <>
                  {p.footprintsPublic && (
                    <Link to={`/u/${p.username}/footprints`} className="btn-outline btn-sm">
                      <Footprints size={13} /> {t("profile.footprintsShort")}
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (!me) {
                        toast(t("profile.follow.loginRequired"), "info");
                        return;
                      }
                      follow.mutate();
                    }}
                    disabled={follow.isPending}
                    className={cn(
                      follow.isPending && "opacity-60",
                      p.isFollowing ? "btn-outline btn-sm" : "btn-primary btn-sm",
                    )}
                  >
                    {p.isFollowing ? <UserCheck size={13} /> : <UserPlus size={13} />}
                    {p.isFollowing ? t("profile.follow.following") : t("profile.follow.follow")}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-[13px] text-ink-soft sm:gap-x-8">
            {[
              { label: t("profile.stats.posts"), value: counts?.posts ?? 0 },
              { label: t("profile.stats.guides"), value: counts?.guides ?? 0 },
              { label: t("profile.stats.footprints"), value: counts?.footprints ?? 0 },
              { label: t("profile.stats.followers"), value: counts?.followers ?? 0, list: "followers" as const },
              { label: t("profile.stats.following"), value: counts?.following ?? 0, list: "following" as const },
            ].map((s) =>
              s.list && canViewFollowLists ? (
                <button
                  key={s.label}
                  type="button"
                  onClick={() => setFollowList(s.list)}
                  className="group text-left transition"
                  aria-label={t("profile.stats.viewListAria", { label: s.label })}
                >
                  <b className="font-semibold text-ink tabular-nums">{s.value}</b>{" "}
                  <span className="text-stone transition group-hover:text-ink">{s.label}</span>
                </button>
              ) : (
                <span key={s.label} title={s.list ? t("profile.followListsPrivate") : undefined}>
                  <b className="font-semibold text-ink tabular-nums">{s.value}</b>{" "}
                  <span className="text-stone">{s.label}</span>
                </span>
              ),
            )}
          </div>

          <div className="mt-4 space-y-1.5 text-[13px] leading-relaxed">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] font-medium">
              {p.displayName}
              {genderText && (
                <span className="rounded-full border border-line px-1.5 py-px text-[10px] font-normal text-ink-soft">
                  {genderText}
                </span>
              )}
            </p>
            <p className="text-ink-soft">{p.bio || t("profile.bio.empty")}</p>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone">
              {p.homeCity && (
                <span className="flex items-center gap-1">
                  <MapPin size={11} /> {t("profile.homeCity", { city: p.homeCity })}
                </span>
              )}
              <span className="flex items-center gap-1">
                <CalendarDays size={11} /> {t("profile.joinedAt", { date: formatDate(p.createdAt) })}
              </span>
              <span>{t("profile.likesReceived", { count: counts?.likesReceived ?? 0 })}</span>
            </p>
          </div>
        </div>
      </header>

      {/* 水印预览：用你最新的一张照片做样片，轻轻放在简介下方 */}
      {isMe && (
        <Link
          to="/settings"
          className="group mt-4 flex items-center gap-3 sm:ml-[198px] sm:max-w-[540px]"
        >
          <span className="relative block h-[58px] w-[44px] shrink-0 overflow-hidden rounded-[5px] bg-mist shadow-[0_1px_5px_rgba(0,0,0,0.14)] ring-1 ring-black/5 dark:ring-white/10">
            {watermarkPreview ? (
              <SmartImage
                src={watermarkPreview.thumbUrl || watermarkPreview.url}
                alt={t("profile.watermark.previewAlt")}
                seed={p.username}
                className="h-full w-full"
                imgClassName={filterClass(watermarkPreview.filter)}
              />
            ) : (
              <span
                className="block h-full w-full"
                style={{ background: gradientFor(p.username) }}
              />
            )}
            <Watermark
              template={p.watermarkTemplate}
              enabled={p.watermarkEnabled}
              username={p.username}
              displayName={p.displayName}
              gender={p.gender}
              cameraBrand={p.cameraBrand}
              cameraBrandMark={p.cameraBrandMark}
              city={p.homeCity || t("common.onTheRoad")}
              date={formatDate(new Date().toISOString())}
              compact
              micro
            />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[11px] text-stone">
              {t("profile.watermark.label")}
              <span
                className={cn(
                  "h-1 w-1 rounded-full",
                  p.watermarkEnabled ? "bg-ink" : "bg-line",
                )}
              />
              <span className="font-medium text-ink-soft">
                {p.watermarkEnabled
                  ? localizedWatermarkTemplate(findWatermarkTemplate(p.watermarkTemplate), locale).name
                  : t("profile.watermark.off")}
              </span>
            </p>
            <p className="mt-1 truncate text-[10px] text-stone/85">
              {p.watermarkEnabled ? t("profile.watermark.descOn") : t("profile.watermark.descOff")}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full px-2 py-1 text-[11px] text-stone transition group-hover:text-ink-soft">
            {t("profile.watermark.adjust")}
            <ChevronRight size={12} className="transition group-hover:translate-x-0.5" />
          </span>
        </Link>
      )}

      {/* 标签页 */}
      <div className="mt-7 grid grid-cols-3 border-t border-line">
        {tabs.map((tabItem) => {
          const Icon = tabItem.icon;
          return (
            <button
              key={tabItem.id}
              type="button"
              onClick={() => setTab(tabItem.id)}
              className={cn(
                "-mt-px flex items-center justify-center gap-1.5 border-t-[1.5px] py-3.5 text-[11px] tracking-[0.02em] transition",
                tab === tabItem.id
                  ? "border-ink font-medium text-ink"
                  : "border-transparent text-stone hover:text-ink-soft",
              )}
            >
              <Icon size={13} />
              {tabItem.label}
              <span className="tabular-nums">
                {tabItem.id === "posts"
                  ? counts?.posts ?? 0
                  : tabItem.id === "guides"
                    ? counts?.guides ?? 0
                    : ""}
              </span>
            </button>
          );
        })}
      </div>

      {/* 内容 */}
      <div className="mt-1">
        {tab === "guides" ? (
          guides.isLoading ? (
            <div className="grid grid-cols-3 gap-[3px] sm:gap-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="skeleton aspect-square" />
              ))}
            </div>
          ) : guides.data && guides.data.items.length > 0 ? (
            <div className="grid grid-cols-3 gap-[3px] sm:gap-2">
              {guides.data.items.map((g) => {
                const loading = editLoadingId === (g.id || g.postId);
                return (
                  <div key={g.id} className="group relative aspect-square overflow-hidden">
                    <Link
                      to={`/guides/${g.id}`}
                      className="absolute inset-0 block"
                      aria-label={t("profile.guides.viewAria", { title: g.title })}
                    >
                      <GuideArtwork
                        title={g.title}
                        city={g.city}
                        days={g.days}
                        budget={g.budget}
                        highlights={g.content.highlights}
                        points={getGuidePoints(g.content)}
                        seed={g.id || g.title}
                        variant="tile"
                        className="h-full w-full"
                        reserveActions={isMe && Boolean(g.postId)}
                      />
                    </Link>

                    {isMe && g.postId && (
                      <PostManageActions
                        onEdit={() => void openGuideEdit(g)}
                        onDelete={() =>
                          confirmDelete({
                            id: g.postId as string,
                            title: g.title,
                            type: "guide",
                            metadata: { guideId: g.id },
                          })
                        }
                        editLoading={loading}
                        editLabel={t("profile.edit")}
                        deleteLabel={t("profile.delete.confirm")}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty
              text={isMe ? t("profile.guides.emptyMine") : t("profile.guides.emptyOther")}
              cta={isMe ? { to: "/ai", label: t("profile.guides.emptyCta") } : undefined}
            />
          )
        ) : (tab === "saved" ? saved : posts).isLoading ? (
          <div className="grid grid-cols-3 gap-[3px] sm:gap-2">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="skeleton aspect-square" />
            ))}
          </div>
        ) : list.length > 0 ? (
          <>
            <PostGrid posts={list} />
            {/* 滚动哨兵：进入视口即加载下一页 */}
            <div ref={sentinelRef} aria-hidden className="h-px w-full" />
            <div
              role="status"
              className="flex items-center justify-center gap-1.5 pb-2 pt-6 text-[11px] text-stone"
            >
              {activePosts.isFetchingNextPage ? (
                <>
                  <Loader2 size={12} className="animate-spin" />
                  {t("profile.posts.loadingMore")}
                </>
              ) : activePosts.hasNextPage ? (
                <>{t("profile.posts.keepScrolling")}</>
              ) : (
                <>{t("profile.posts.endOfList", { count: list.length })}</>
              )}
            </div>
          </>
        ) : (
          <Empty
            text={
              tab === "saved"
                ? t("profile.saved.empty")
                : isMe
                  ? t("profile.posts.emptyMine")
                  : t("profile.posts.emptyOther")
            }
            cta={
              isMe
                ? {
                    to: tab === "saved" ? "/explore" : "/create",
                    label:
                      tab === "saved" ? t("profile.saved.exploreCta") : t("profile.posts.firstCta"),
                  }
                : undefined
            }
          />
        )}
      </div>

      <p className="mt-12 text-center text-[10px] tracking-[0.04em] text-stone">
        {t("profile.footerTagline")}
      </p>

      <EditPostDialog
        post={editingPost}
        onClose={() => setEditingPost(null)}
        onSaved={(updated) => {
          setEditingPost(null);
          invalidateWorkViews(updated);
        }}
      />

      <FollowListDialog
        open={followList !== null}
        mode={followList ?? "followers"}
        username={username}
        onClose={() => setFollowList(null)}
      />
    </div>
  );
}

function Empty({ text, cta }: { text: string; cta?: { to: string; label: string } }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
      <Grid3X3 size={28} strokeWidth={1.2} className="text-stone" />
      <p className="mt-1 text-[14px] font-semibold">{text}</p>
      {cta && (
        <Link to={cta.to} className="btn-coral btn-sm mt-2">
          {cta.label}
        </Link>
      )}
    </div>
  );
}

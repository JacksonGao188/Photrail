import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type TouchEvent as ReactTouchEvent,
} from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  AtSign,
  Camera,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Pencil,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type { Comment, ExifMeta } from "@photrail/shared";
import { PHOTO_FILTERS, genderLabel } from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { useConfirm } from "@/components/ConfirmDialog";
import { ContentActions } from "@/components/ContentActions";
import { EditPostDialog } from "@/components/EditPostDialog";
import { ImageLightbox } from "@/components/ImageLightbox";
import { LivePhotoView } from "@/components/LivePhotoView";
import { SmartImage } from "@/components/SmartImage";
import { Watermark } from "@/components/Watermark";
import { useToast } from "@/components/Toast";
import { cn, filterClass, formatDate, gradientFor, timeAgo } from "@/lib/utils";
import * as api from "@/api";

export function PostDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [mediaIndex, setMediaIndex] = useState(0);
  const [slideDir, setSlideDir] = useState<1 | -1>(1);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  /** 横向滑动切图后浏览器仍会补发 click，短暂抑制以免误开大图 */
  const suppressClick = useRef(false);
  const [comment, setComment] = useState("");
  const [editing, setEditing] = useState(false);
  const [replyTo, setReplyTo] = useState<{ parentId: string; username: string; displayName: string } | null>(null);
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState("");
  const [mentionIndex, setMentionIndex] = useState(0);
  const commentInputRef = useRef<HTMLInputElement>(null);

  const postQuery = useQuery({ queryKey: ["post", id], queryFn: () => api.fetchPost(id), enabled: Boolean(id) });
  const commentsQuery = useQuery({
    queryKey: ["comments", id],
    queryFn: () => api.fetchComments(id),
    enabled: Boolean(id),
  });

  const addComment = useMutation({
    mutationFn: (payload: { content: string; parentId?: string }) =>
      api.addComment(id, payload.content, payload.parentId),
    onSuccess: () => {
      setComment("");
      setReplyTo(null);
      setMentionOpen(false);
      setMentionQuery("");
      void queryClient.invalidateQueries({ queryKey: ["comments", id] });
      void queryClient.invalidateQueries({ queryKey: ["post", id] });
    },
    onError: (err) => toast(err instanceof Error ? err.message : "评论失败", "error"),
  });

  const mentionCandidates = useMemo(() => {
    const author = postQuery.data?.post.user;
    const items = commentsQuery.data?.items ?? [];
    const seen = new Set<string>();
    const people: { id: string; username: string; displayName: string; avatarUrl: string }[] = [];
    const add = (person?: { id: string; username: string; displayName: string; avatarUrl: string }) => {
      if (!person || !person.username || person.id === user?.id) return;
      const key = person.username.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      people.push(person);
    };
    add(author);
    items.forEach((item) => add(item.user));
    return people;
  }, [postQuery.data?.post.user, commentsQuery.data?.items, user?.id]);

  const filteredMentions = useMemo(() => {
    const query = mentionQuery.trim().toLowerCase();
    if (!query) return mentionCandidates.slice(0, 6);
    return mentionCandidates
      .filter(
        (person) =>
          person.username.toLowerCase().includes(query) ||
          person.displayName.toLowerCase().includes(query),
      )
      .slice(0, 6);
  }, [mentionCandidates, mentionQuery]);

  useEffect(() => {
    setMentionIndex(0);
  }, [mentionQuery, mentionOpen]);

  const totalMedia = postQuery.data?.post.media.length ?? 0;

  useEffect(() => {
    setMediaIndex(0);
    setSlideDir(1);
    setLightboxOpen(false);
    setComment("");
    setReplyTo(null);
    setMentionOpen(false);
    setMentionQuery("");
  }, [id]);

  function step(delta: number) {
    if (totalMedia < 2) return;
    setSlideDir(delta > 0 ? 1 : -1);
    setMediaIndex((current) => (current + delta + totalMedia) % totalMedia);
  }

  function goTo(index: number) {
    if (totalMedia < 2 || index === mediaIndex) return;
    setSlideDir(index > mediaIndex ? 1 : -1);
    setMediaIndex(index);
  }

  useEffect(() => {
    if (!postQuery.data || window.location.hash !== "#comments") return;
    const timer = window.setTimeout(() => {
      document.getElementById("comments")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 100);
    return () => window.clearTimeout(timer);
  }, [postQuery.data]);

  useEffect(() => {
    if (totalMedia < 2 || lightboxOpen) return;
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [totalMedia, lightboxOpen]);

  function applyMention(person: { username: string }) {
    const input = commentInputRef.current;
    const cursor = input?.selectionStart ?? comment.length;
    const before = comment.slice(0, cursor);
    const after = comment.slice(cursor);
    const replaced = before.replace(/(^|\s)@([^\s@]*)$/, (_match, lead: string) => `${lead}@${person.username} `);
    const next = replaced + after;
    setComment(next);
    setMentionOpen(false);
    setMentionQuery("");
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(replaced.length, replaced.length);
    });
  }

  function openMentions() {
    if (!user) {
      toast("登录后就可以 @ 好友啦", "info");
      navigate("/auth");
      return;
    }
    const input = commentInputRef.current;
    const cursor = input?.selectionStart ?? comment.length;
    const before = comment.slice(0, cursor);
    const after = comment.slice(cursor);
    const spacer = before && !/\s$/.test(before) ? " " : "";
    const insert = `${spacer}@`;
    setComment(before + insert + after);
    setMentionOpen(true);
    setMentionQuery("");
    requestAnimationFrame(() => {
      input?.focus();
      const pos = before.length + insert.length;
      input?.setSelectionRange(pos, pos);
    });
  }

  function handleCommentChange(e: ChangeEvent<HTMLInputElement>) {
    const value = e.target.value;
    const cursor = e.target.selectionStart ?? value.length;
    setComment(value);
    const match = /(?:^|\s)@([^\s@]*)$/.exec(value.slice(0, cursor));
    if (match) {
      setMentionQuery(match[1]);
      setMentionOpen(true);
    } else {
      setMentionOpen(false);
      setMentionQuery("");
    }
  }

  function handleCommentKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    if (mentionOpen) {
      if (e.key === "Escape") {
        e.preventDefault();
        setMentionOpen(false);
        return;
      }
      if (filteredMentions.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setMentionIndex((current) => (current + 1) % filteredMentions.length);
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setMentionIndex((current) => (current - 1 + filteredMentions.length) % filteredMentions.length);
          return;
        }
        if (e.key === "Enter" || e.key === "Tab") {
          e.preventDefault();
          applyMention(filteredMentions[mentionIndex]);
          return;
        }
      }
      if (e.key === "Enter") {
        e.preventDefault();
        return;
      }
    }
  }

  function startReply(target: Comment) {
    if (!user) {
      toast("登录后就可以回复啦", "info");
      navigate("/auth");
      return;
    }
    setReplyTo({ parentId: target.id, username: target.user.username, displayName: target.user.displayName });
    setMentionOpen(false);
    setMentionQuery("");
    commentInputRef.current?.focus();
  }

  function handleTouchStart(e: ReactTouchEvent<HTMLDivElement>) {
    const touch = e.touches.item(0);
    if (!touch) return;
    touchStart.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(e: ReactTouchEvent<HTMLDivElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    const touch = e.changedTouches.item(0);
    if (!start || !touch || totalMedia < 2) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      suppressClick.current = true;
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 350);
      step(dx < 0 ? 1 : -1);
    }
  }

  if (postQuery.isLoading) {
    return <div className="mx-auto max-w-[935px] px-4 py-8"><div className="skeleton h-[520px] rounded-lg" /></div>;
  }
  if (postQuery.isError || !postQuery.data) {
    return (
      <div className="mx-auto max-w-lg px-5 py-24 text-center">
        <p className="display text-3xl">这篇旅记不见了</p>
        <Link to="/" className="btn-primary btn-sm mt-6">回到首页</Link>
      </div>
    );
  }

  const post = postQuery.data.post;
  const media = post.media[mediaIndex] ?? post.media[0];
  const isMine = user?.id === post.user.id;
  const guideId = post.metadata?.guideId as string | undefined;
  const routeId = post.metadata?.routeId as string | undefined;
  const filterName = PHOTO_FILTERS.find((f) => f.id === (media?.filter || "original"))?.name;

  // 全屏预览只在图片之间切换，视频保留原地的播放器
  const imageMedia = post.media.filter((item) => item.kind !== "video");
  const lightboxIndex = Math.max(0, imageMedia.findIndex((item) => item.id === media?.id));
  const canPreview = Boolean(media) && media.kind !== "video";

  function handleLightboxIndex(next: number) {
    const target = imageMedia[next];
    if (!target) return;
    const targetIndex = post.media.findIndex((item) => item.id === target.id);
    if (targetIndex < 0 || targetIndex === mediaIndex) return;
    setSlideDir(targetIndex > mediaIndex ? 1 : -1);
    setMediaIndex(targetIndex);
  }

  async function remove() {
    const linked = post.type === "guide" ? "关联的 AI 攻略 / 路线也会一起删除。" : "";
    const ok = await confirm({
      title: `删除「${post.title || "这篇旅记"}」？`,
      description: `${linked}删除后无法恢复。`,
      confirmText: "删除",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await api.deletePost(post.id);
      void queryClient.invalidateQueries({ queryKey: ["posts"] });
      void queryClient.invalidateQueries({ queryKey: ["user-posts", post.user.username] });
      void queryClient.invalidateQueries({ queryKey: ["profile", post.user.username] });
      void queryClient.invalidateQueries({ queryKey: ["guides"] });
      void queryClient.invalidateQueries({ queryKey: ["routes"] });
      toast("已删除");
      navigate("/");
    } catch (err) {
      toast(err instanceof Error ? err.message : "删除失败", "error");
    }
  }

  function invalidateAfterEdit(updated: typeof post) {
    queryClient.setQueryData(["post", updated.id], { post: updated });
    void queryClient.invalidateQueries({ queryKey: ["post", updated.id] });
    void queryClient.invalidateQueries({ queryKey: ["posts"] });
    void queryClient.invalidateQueries({ queryKey: ["user-posts", updated.user.username] });
    void queryClient.invalidateQueries({ queryKey: ["profile", updated.user.username] });
    void queryClient.invalidateQueries({ queryKey: ["guides"] });
    void queryClient.invalidateQueries({ queryKey: ["routes"] });
    void queryClient.invalidateQueries({ queryKey: ["user-guides", updated.user.username] });
  }

  return (
    <div className="mx-auto w-full max-w-[935px] px-4 py-5 sm:px-6 sm:py-7">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => history.back()} className="btn-ghost btn-sm -ml-2">
          <ArrowLeft size={14} /> 返回
        </button>
        {isMine && (
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setEditing(true)} className="btn-ghost btn-sm">
              <Pencil size={14} /> 编辑
            </button>
            <button type="button" onClick={() => void remove()} className="btn-ghost btn-sm text-like hover:bg-like/10">
              <Trash2 size={14} /> 删除
            </button>
          </div>
        )}
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-8">
        {/* 媒体 */}
        <div className="lg:sticky lg:top-6">
          <div
            className="surface relative touch-pan-y overflow-hidden bg-mist"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <div
              key={media?.id ?? mediaIndex}
              className={cn(
                "relative",
                post.media.length > 1 && (slideDir === 1 ? "media-slide-next" : "media-slide-prev"),
                canPreview && "cursor-zoom-in",
              )}
              title={canPreview ? "点击查看大图" : undefined}
              onClick={() => {
                if (!canPreview || suppressClick.current) return;
                setLightboxOpen(true);
              }}
            >
              {post.media.length > 0 ? (
                media.kind === "video" ? (
                  // 和图片共用 4:5 固定画框，横屏视频用 letterbox 居中，避免高度随比例塌陷。
                  <div className="relative aspect-[4/5] max-h-[680px] w-full bg-black">
                    <video
                      src={media.url}
                      controls
                      playsInline
                      preload="metadata"
                      className="h-full w-full object-contain"
                    />
                  </div>
                ) : (
                  <>
                    {media.liveVideoUrl ? (
                      <LivePhotoView
                        videoSrc={media.liveVideoUrl}
                        className="max-h-[680px] aspect-[4/5] w-full"
                        videoClassName={filterClass(media.filter)}
                      >
                        <SmartImage
                          src={media.url}
                          alt={post.title || "旅记照片"}
                          seed={post.id}
                          className="h-full w-full"
                          imgClassName={filterClass(media.filter)}
                          eager
                        />
                      </LivePhotoView>
                    ) : (
                      <SmartImage
                        src={media.url}
                        alt={post.title || "旅记照片"}
                        seed={post.id}
                        className="max-h-[680px] aspect-[4/5] w-full"
                        imgClassName={filterClass(media.filter)}
                        eager
                      />
                    )}
                    <Watermark
                      template={post.user.watermarkTemplate}
                      enabled={post.user.watermarkEnabled}
                      username={post.user.username}
                      displayName={post.user.displayName}
                      gender={post.user.gender}
                      cameraBrand={post.user.cameraBrand}
                      cameraBrandMark={post.user.cameraBrandMark}
                      city={post.city}
                      date={formatDate(post.createdAt)}
                      exif={media.exif}
                    />
                  </>
                )
              ) : (
                <div
                  className="flex aspect-[4/5] max-h-[680px] w-full items-center justify-center overflow-hidden p-10"
                  style={{ background: gradientFor(post.id) }}
                >
                  <p className="display line-clamp-6 max-w-lg text-center text-3xl leading-snug text-white/95">
                    {post.content || post.title}
                  </p>
                </div>
              )}
            </div>

            {post.media.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => step(-1)}
                  aria-label="上一张照片"
                  className="absolute left-2 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/45 text-white backdrop-blur transition hover:bg-black/65 active:scale-95 sm:left-3 sm:h-10 sm:w-10"
                >
                  <ChevronLeft size={20} />
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  aria-label="下一张照片"
                  className="absolute right-2 top-1/2 z-20 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-black/45 text-white backdrop-blur transition hover:bg-black/65 active:scale-95 sm:right-3 sm:h-10 sm:w-10"
                >
                  <ChevronRight size={20} />
                </button>
                <span className="absolute right-3 top-3 z-20 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium tabular-nums text-white backdrop-blur">
                  {mediaIndex + 1} / {post.media.length}
                </span>
                {/* 底部圆点：与首页卡片一致，当前项只高亮不放大 */}
                <div className="pointer-events-none absolute inset-x-0 bottom-2.5 z-20 flex justify-center">
                  <div className="flex items-center gap-1.5 rounded-full bg-black/25 px-2 py-1 backdrop-blur-sm">
                    {post.media.map((item, i) => (
                      <span
                        key={item.id}
                        className={cn(
                          "h-1.5 w-1.5 rounded-full transition",
                          i === mediaIndex
                            ? "bg-white shadow-[0_0_3px_rgba(0,0,0,0.5)]"
                            : "bg-white/45",
                        )}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          {post.media.length > 1 && (
            <div className="hide-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
              {post.media.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => goTo(i)}
                  className={cn(
                    "h-14 w-14 shrink-0 overflow-hidden rounded-md border-2 transition",
                    i === mediaIndex ? "border-ink" : "border-transparent opacity-60 hover:opacity-100",
                  )}
                >
                  <img src={m.thumbUrl || m.url} alt={`第 ${i + 1} 张`} loading="lazy" className={cn("h-full w-full object-cover", filterClass(m.filter))} />
                </button>
              ))}
            </div>
          )}

          {isMine && media?.exif && Object.keys(media.exif).length > 0 && (
            <ExifPanel exif={media.exif} filterName={filterName || "原图"} />
          )}
        </div>

        {/* 正文 + 互动 */}
        <div>
          <div className="flex items-center gap-2 text-[11px] text-stone">
            <span className={cn("rounded-full px-2.5 py-1 font-semibold tracking-wide", post.type === "guide" ? "bg-mist text-ink-soft" : "bg-ink/5 text-ink-soft")}>
              {post.type === "guide" ? "AI 攻略" : post.type === "video" ? "影像" : post.type === "text" ? "随笔" : "旅记"}
            </span>
            {post.city && (
              <span className="flex items-center gap-1">
                <MapPin size={11} /> {post.locationName || post.city}
              </span>
            )}
            <span>·</span>
            <span>{timeAgo(post.createdAt)}</span>
          </div>

          <h1 className="display mt-3 text-2xl font-medium leading-tight sm:text-3xl">
            {post.title || "无题旅记"}
          </h1>
          <p className="mt-5 whitespace-pre-wrap text-[15px] leading-[1.95] text-ink-soft/90">{post.content}</p>

          {post.tags.length > 0 && (
            <div className="mt-5 flex flex-wrap gap-2">
              {post.tags.map((tag) => (
                <Link key={tag} to={`/search?q=${encodeURIComponent(tag)}`} className="tag hover:bg-mist hover:text-ink-soft">
                  #{tag}
                </Link>
              ))}
            </div>
          )}

          {(guideId || routeId) && (
            <Link
              to={guideId ? `/guides/${guideId}` : `/routes/${routeId}`}
              className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-line bg-mist/70 px-4 py-3 text-sm text-ink-soft transition hover:border-line"
            >
              <span className="flex items-center gap-2">
                <Sparkles size={15} />
                {guideId ? "打开完整 AI 攻略" : "打开完整路线"}
              </span>
              <span className="text-xs">查看 →</span>
            </Link>
          )}

          {post.poi && (
            <Link
              to={`/pois/${post.poi.id}`}
              className="mt-3 flex items-center gap-3 rounded-lg border border-line bg-paper px-3 py-2.5 transition hover:border-ink/30"
            >
              <SmartImage src={post.poi.coverUrl} alt={post.poi.name} seed={post.poi.id} className="h-12 w-12 rounded-md" />
              <div className="min-w-0">
                <p className="text-[10px] text-stone">关联景点</p>
                <p className="truncate text-sm font-medium">{post.poi.name}</p>
              </div>
            </Link>
          )}

          <ContentActions post={post} className="mt-6 border-y border-line py-3" />


          <Link to={`/u/${post.user.username}`} className="mt-4 flex items-center gap-3 rounded-lg p-2 transition hover:bg-ink/[0.03]">
            <Avatar name={post.user.displayName} src={post.user.avatarUrl} size="md" />
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                <span className="truncate">{post.user.displayName}</span>
                {genderLabel(post.user.gender) && (
                  <span className="shrink-0 rounded-full border border-line px-1.5 py-px text-[10px] font-normal text-ink-soft">
                    {genderLabel(post.user.gender)}
                  </span>
                )}
              </p>
              <p className="truncate text-xs text-stone">
                @{post.user.username} {post.user.homeCity ? `· 常驻 ${post.user.homeCity}` : ""}
              </p>
            </div>
            <span className="ml-auto text-[11px] text-stone">{post.user.counts?.followers ?? 0} 粉丝</span>
          </Link>

          {/* 评论 */}
          <div id="comments" className="mt-8 scroll-mt-6">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              评论 <span className="text-sm font-normal text-stone">{commentsQuery.data?.items.length ?? 0}</span>
            </h2>

            {replyTo && (
              <div className="mt-4 flex items-center gap-2 rounded-lg border border-line bg-mist/60 px-3 py-2 text-xs text-ink-soft">
                <span className="truncate">
                  正在回复 <span className="font-medium">@{replyTo.username}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTo(null)}
                  aria-label="取消回复"
                  className="ml-auto flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition hover:bg-ink/10"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            <form
              className="relative mt-4 flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!user) {
                  navigate("/auth");
                  return;
                }
                if (!comment.trim()) return;
                addComment.mutate({ content: comment.trim(), parentId: replyTo?.parentId });
              }}
            >
              {mentionOpen && (
                <div className="absolute bottom-full left-0 right-0 z-30 mb-2 overflow-hidden rounded-xl border border-line bg-paper shadow-xl sm:left-10">
                  {filteredMentions.length === 0 ? (
                    <p className="px-3 py-3 text-xs text-stone">没有可 @ 的用户</p>
                  ) : (
                    filteredMentions.map((person, i) => (
                      <button
                        key={person.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => applyMention(person)}
                        className={cn(
                          "flex w-full items-center gap-2.5 px-3 py-2 text-left transition",
                          i === mentionIndex ? "bg-mist" : "hover:bg-ink/[0.04]",
                        )}
                      >
                        <Avatar name={person.displayName} src={person.avatarUrl} size="xs" />
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium">{person.displayName}</span>
                          <span className="block truncate text-[10px] text-stone">@{person.username}</span>
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
              <Avatar name={user?.displayName || "访客"} src={user?.avatarUrl} size="sm" />
              <input
                ref={commentInputRef}
                value={comment}
                onChange={handleCommentChange}
                onKeyDown={handleCommentKeyDown}
                placeholder={user ? "说点什么… 输入 @ 可提及好友" : "登录后参与讨论"}
                className="field py-2.5"
                maxLength={500}
              />
              <button
                type="button"
                onClick={openMentions}
                className="btn-ghost btn-sm shrink-0 px-2"
                aria-label="提及某人"
                title="提及某人"
              >
                <AtSign size={15} />
              </button>
              <button
                type="submit"
                disabled={addComment.isPending || !comment.trim()}
                className="btn-primary btn-sm shrink-0"
                aria-label="发送评论"
              >
                <Send size={14} />
              </button>
            </form>

            <div className="mt-4 space-y-4">
              {commentsQuery.data?.items.map((c) => (
                <div
                  key={c.id}
                  className={cn("flex gap-2.5", c.parentId && "ml-6 sm:ml-9")}
                >
                  <Avatar name={c.user.displayName} src={c.user.avatarUrl} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <Link to={`/u/${c.user.username}`} className="text-xs font-medium hover:text-ink-soft">
                        {c.user.displayName}
                      </Link>
                      <span className="text-[10px] text-stone">{timeAgo(c.createdAt)}</span>
                      <button
                        type="button"
                        onClick={() => startReply(c)}
                        className="ml-auto text-[10px] text-stone transition hover:text-ink-soft"
                      >
                        回复
                      </button>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                      {c.replyToUsername && (
                        <span className="font-medium text-ink-soft">回复 @{c.replyToDisplayName || c.replyToUsername}：</span>
                      )}
                      {renderCommentContent(c.content)}
                    </p>
                  </div>
                </div>
              ))}
              {commentsQuery.data?.items.length === 0 && (
                <p className="py-4 text-xs text-stone">还没有评论，来聊两句吧。</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {lightboxOpen && imageMedia.length > 0 && (
        <ImageLightbox
          images={imageMedia}
          index={lightboxIndex}
          title={post.title || "旅记照片"}
          onIndexChange={handleLightboxIndex}
          onClose={() => setLightboxOpen(false)}
        />
      )}

      <EditPostDialog
        post={editing ? post : null}
        onClose={() => setEditing(false)}
        onSaved={(updated) => {
          setEditing(false);
          invalidateAfterEdit(updated);
        }}
      />
    </div>
  );
}

/** 把评论里的 @username 渲染成高亮，其余部分保持原文 */
function renderCommentContent(content: string) {
  return content.split(/(@[A-Za-z0-9_]+)/g).map((part, i) =>
    /^@[A-Za-z0-9_]+$/.test(part) ? (
      <span key={i} className="font-medium text-ink-soft">
        {part}
      </span>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

function ExifPanel({ exif, filterName }: { exif: ExifMeta; filterName: string }) {
  const rows: [string, string | undefined][] = [
    ["相机", exif.camera],
    ["镜头", exif.lens],
    ["拍摄时间", exif.dateTaken],
    ["光圈", exif.aperture],
    ["快门", exif.shutter],
    ["ISO", exif.iso],
    ["焦距", exif.focalLength],
    ["尺寸", exif.width && exif.height ? `${exif.width} × ${exif.height}` : undefined],
    ["定位", exif.gpsLat != null && exif.gpsLng != null ? `${exif.gpsLat.toFixed(4)}, ${exif.gpsLng.toFixed(4)}` : undefined],
  ];
  const visible = rows.filter(([, v]) => v);
  if (visible.length === 0) return null;

  return (
    <div className="surface mt-3 p-4">
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-xs font-medium">
          <Camera size={13} /> 拍摄元数据
        </p>
        <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[10px] text-stone">滤镜 · {filterName}</span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 text-[11px] sm:grid-cols-3">
        {visible.map(([label, value]) => (
          <div key={label}>
            <dt className="text-stone">{label}</dt>
            <dd className="mt-0.5 truncate font-medium text-ink-soft" title={value}>
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[10px] leading-relaxed text-stone/80">
        元数据随照片一同保存；对外展示时仅显示你选择的水印模版。
      </p>
    </div>
  );
}

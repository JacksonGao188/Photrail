import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bookmark,
  Heart,
  MapPin,
  MessageCircle,
  Play,
  Send,
  Sparkles,
} from "lucide-react";
import type { Post } from "@trailog/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { PostVisual } from "@/components/PostVisual";
import { Watermark } from "@/components/Watermark";
import { useToast } from "@/components/Toast";
import { cn, formatDate, timeAgo } from "@/lib/utils";
import * as api from "@/lib/api";

interface PostCardProps {
  post: Post;
  index?: number;
}

export function postHref(post: Post): string {
  const guideId = post.metadata?.guideId as string | undefined;
  const routeId = post.metadata?.routeId as string | undefined;
  if (post.type === "guide" && guideId) return `/guides/${guideId}`;
  if (post.type === "guide" && routeId) return `/routes/${routeId}`;
  return `/posts/${post.id}`;
}

const TYPE_LABEL: Record<Post["type"], string> = {
  photo: "旅记",
  video: "影像",
  text: "随笔",
  guide: "AI 攻略",
};

export function PostCard({ post, index = 0 }: PostCardProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [liked, setLiked] = useState(post.liked);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [saved, setSaved] = useState(post.saved);
  const [busy, setBusy] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [mediaIndex, setMediaIndex] = useState(0);

  useEffect(() => {
    setLiked(post.liked);
    setLikeCount(post.likeCount);
    setSaved(post.saved);
  }, [post.liked, post.likeCount, post.saved]);

  useEffect(() => {
    setMediaIndex(0);
  }, [post.id]);

  const media = post.media?.[mediaIndex] ?? post.media?.[0];
  const isGuide = post.type === "guide";
  const href = postHref(post);
  const caption = post.title || post.content;

  async function act(kind: "like" | "save") {
    if (!user) {
      toast("登录后就可以收藏和点赞啦", "info");
      navigate("/auth");
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      if (kind === "like") {
        const res = await api.toggleLike(post.id);
        setLiked(res.liked);
        setLikeCount(res.likeCount);
      } else {
        const res = await api.toggleSave(post.id);
        setSaved(res.saved);
        toast(res.saved ? "已收进行囊" : "已取消收藏");
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "操作失败", "error");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (shareBusy) return;
    setShareBusy(true);
    const url = `${window.location.origin}${href}`;
    try {
      await navigator.clipboard.writeText(url);
      toast("链接已复制，分享给同行的朋友吧");
    } catch {
      toast(url, "info");
    } finally {
      setShareBusy(false);
    }
  }

  return (
    <article
      className="reveal overflow-hidden rounded-lg border border-line bg-paper pb-3"
      style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
    >
      {/* 作者信息 */}
      <header className="flex items-center gap-3 px-4 py-3">
        <Link to={`/u/${post.user.username}`} className="shrink-0">
          <span className="block rounded-full bg-brand p-[2px]">
            <span className="block rounded-full border-2 border-paper">
              <Avatar name={post.user.displayName} src={post.user.avatarUrl} size="sm" />
            </span>
          </span>
        </Link>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1.5">
            <Link
              to={`/u/${post.user.username}`}
              className="truncate text-[13px] font-semibold text-ink hover:opacity-70"
            >
              {post.user.username}
            </Link>
            <span className="shrink-0 text-[11px] text-stone">· {TYPE_LABEL[post.type]}</span>
          </div>
          <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-stone">
            <MapPin size={10} className="shrink-0" />
            {post.locationName || post.city || "在途中"}
          </p>
        </div>
        {isGuide && (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-pine-soft px-2 py-1 text-[10px] font-semibold text-pine">
            <Sparkles size={10} />
            AI
          </span>
        )}
      </header>

      {/* 影像 / 攻略 / 路线封面 */}
      <Link to={href} className="group block">
        <div className="relative overflow-hidden">
          <PostVisual
            post={post}
            index={index}
            variant="feed"
            className="aspect-[4/5]"
            onMediaIndexChange={setMediaIndex}
          />
          {media && (
            <Watermark
              template={post.user.watermarkTemplate}
              enabled={post.user.watermarkEnabled}
              username={post.user.username}
              displayName={post.user.displayName}
              city={post.city}
              date={formatDate(post.createdAt)}
              exif={media.exif}
              compact
            />
          )}
          {media?.kind === "video" && (
            <span className="absolute right-3 top-3 flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur">
              <Play size={10} fill="currentColor" /> 视频
            </span>
          )}
        </div>
      </Link>

      {/* 操作栏 */}
      <div className="flex items-center gap-4 px-4 pb-1 pt-2.5">
        <button
          type="button"
          onClick={() => void act("like")}
          className={cn(
            "flex items-center gap-1.5 text-ink transition hover:opacity-60",
            liked && "text-like hover:text-like",
          )}
          aria-label={liked ? "取消点赞" : "点赞"}
        >
          <Heart
            size={24}
            strokeWidth={1.7}
            fill={liked ? "currentColor" : "none"}
            className={liked ? "animate-[reveal_0.25s_ease]" : ""}
          />
          <span className="text-xs font-medium tabular-nums">{likeCount || ""}</span>
        </button>
        <Link
          to={href}
          className="flex items-center gap-1.5 text-ink transition hover:opacity-60"
          aria-label="查看评论"
        >
          <MessageCircle size={24} strokeWidth={1.7} />
          <span className="text-xs font-medium tabular-nums">{post.commentCount || ""}</span>
        </Link>
        <button
          type="button"
          onClick={() => void share()}
          className="text-ink transition hover:opacity-60"
          aria-label="分享"
        >
          <Send size={23} strokeWidth={1.7} />
        </button>
        <button
          type="button"
          onClick={() => void act("save")}
          className={cn(
            "ml-auto text-ink transition hover:opacity-60",
            saved && "text-ink hover:text-ink",
          )}
          aria-label={saved ? "取消收藏" : "收藏"}
        >
          <Bookmark size={24} strokeWidth={1.7} fill={saved ? "currentColor" : "none"} />
        </button>
      </div>

      {/* 点赞数、说明与时间 */}
      <div className="space-y-1.5 px-4 pt-1 text-[13px] leading-relaxed">
        <p className="font-semibold tabular-nums">
          {likeCount > 0 ? `${likeCount.toLocaleString()} 次赞` : "还没有人点赞"}
        </p>

        <p className="line-clamp-4">
          <Link to={`/u/${post.user.username}`} className="mr-1.5 font-semibold hover:opacity-70">
            {post.user.username}
          </Link>
          <span className="text-ink-soft">{caption}</span>
          {post.tags.length > 0 && (
            <span className="ml-1.5 text-coral">
              {post.tags.slice(0, 3).map((tag) => `#${tag}`).join(" ")}
            </span>
          )}
        </p>

        {post.commentCount > 0 && (
          <Link to={href} className="block text-stone hover:text-ink-soft">
            查看全部 {post.commentCount} 条评论
          </Link>
        )}

        <div className="flex items-center gap-2 pt-0.5">
          <Link to={href} className="text-[11px] uppercase tracking-wide text-stone hover:text-ink-soft">
            {timeAgo(post.createdAt)}
          </Link>
          {post.city && !post.locationName && (
            <span className="text-[11px] text-stone">· {post.city}</span>
          )}
        </div>
      </div>
    </article>
  );
}


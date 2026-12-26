import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bookmark, Heart, MapPin, MessageCircle, Play, Send } from "lucide-react";
import type { Post } from "@photrail/shared";
import { CITY_OPTIONS_EN } from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { Avatar } from "@/components/Avatar";
import { PostVisual } from "@/components/PostVisual";
import { Watermark } from "@/components/Watermark";
import { useSharePost } from "@/components/SharePost";
import { useToast } from "@/components/Toast";
import { useLocale, type Locale } from "@/i18n/LocaleContext";
import { cn, formatDate, timeAgo } from "@/lib/utils";
import * as api from "@/api";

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

const TYPE_LABEL_KEY: Record<
  Post["type"],
  "feed.typeLabel.photo" | "feed.typeLabel.video" | "feed.typeLabel.text" | "feed.typeLabel.guide"
> = {
  photo: "feed.typeLabel.photo",
  video: "feed.typeLabel.video",
  text: "feed.typeLabel.text",
  guide: "feed.typeLabel.guide",
};

function localizeCity(locale: Locale, name: string): string {
  return locale === "en" ? CITY_OPTIONS_EN[name] ?? name : name;
}

export function PostCard({ post, index = 0 }: PostCardProps) {
  const { user } = useAuth();
  const { locale, t } = useLocale();
  const { toast } = useToast();
  const { openShare } = useSharePost();
  const navigate = useNavigate();
  const [liked, setLiked] = useState(post.liked);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [saved, setSaved] = useState(post.saved);
  const [busy, setBusy] = useState(false);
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
  const href = postHref(post);
  const caption = post.title || post.content;
  const genderText =
    post.user.gender === "male"
      ? t("gender.male")
      : post.user.gender === "female"
        ? t("gender.female")
        : "";
  const cityLabel = localizeCity(locale, post.city);

  async function act(kind: "like" | "save") {
    if (!user) {
      toast(t("feed.loginToInteract"), "info");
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
        toast(res.saved ? t("feed.saved") : t("feed.unsaved"));
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : t("feed.actionFailed"), "error");
    } finally {
      setBusy(false);
    }
  }

  function share() {
    const cover = post.media?.[0];
    openShare({
      id: post.id,
      title: post.title || post.content,
      type: post.type,
      city: post.city,
      coverUrl: cover?.thumbUrl || cover?.url,
      href,
    });
  }

  return (
    <article
      className="reveal overflow-hidden rounded-xl border border-line bg-paper pb-4"
      style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
    >
      {/* 作者信息 */}
      <header className="flex items-center gap-3 px-4 py-3">
        <Link to={`/u/${post.user.username}`} className="shrink-0">
          <Avatar name={post.user.displayName} src={post.user.avatarUrl} size="sm" ring={false} />
        </Link>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center gap-1.5">
            <Link
              to={`/u/${post.user.username}`}
              className="truncate text-[13px] font-medium text-ink transition-colors duration-150 hover:text-ink-soft"
            >
              {post.user.username}
            </Link>
            <span className="shrink-0 text-xs text-stone">· {t(TYPE_LABEL_KEY[post.type])}</span>
          </div>
          <p className="mt-1 flex items-center gap-1 truncate text-xs text-stone">
            <MapPin size={12} strokeWidth={1.5} className="shrink-0" />
            {post.locationName || (post.city ? cityLabel : t("feed.onTheWay"))}
          </p>
        </div>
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
              gender={post.user.gender}
              genderText={genderText || undefined}
              cameraBrand={post.user.cameraBrand}
              cameraBrandMark={post.user.cameraBrandMark}
              city={cityLabel}
              date={formatDate(post.createdAt)}
              exif={media.exif}
              compact
            />
          )}
          {media?.kind === "video" && (
            <span className="absolute right-3 top-3 flex items-center gap-1 rounded-md bg-black/55 px-2 py-1 text-[11px] font-medium text-white backdrop-blur">
              <Play size={11} fill="currentColor" /> {t("feed.videoBadge")}
            </span>
          )}
        </div>
      </Link>

      {/* 操作栏 */}
      <div className="flex items-center gap-5 px-4 pb-1 pt-3">
        <button
          type="button"
          onClick={() => void act("like")}
          className={cn(
            "flex items-center gap-1.5 text-ink transition-colors duration-150 hover:text-ink-soft",
            liked && "text-like hover:text-like",
          )}
          aria-label={liked ? t("feed.action.unlike") : t("feed.action.like")}
        >
          <Heart size={18} strokeWidth={1.5} fill={liked ? "currentColor" : "none"} />
          <span className="text-xs font-medium tabular-nums">{likeCount || ""}</span>
        </button>
        <Link
          to={href}
          className="flex items-center gap-1.5 text-ink transition-colors duration-150 hover:text-ink-soft"
          aria-label={t("feed.viewComments")}
        >
          <MessageCircle size={18} strokeWidth={1.5} />
          <span className="text-xs font-medium tabular-nums">{post.commentCount || ""}</span>
        </Link>
        <button
          type="button"
          onClick={() => void share()}
          className="text-ink transition-colors duration-150 hover:text-ink-soft"
          aria-label={t("feed.action.share")}
        >
          <Send size={18} strokeWidth={1.5} />
        </button>
        <button
          type="button"
          onClick={() => void act("save")}
          className={cn(
            "ml-auto text-ink transition-colors duration-150 hover:text-ink-soft",
            saved && "text-ink hover:text-ink",
          )}
          aria-label={saved ? t("feed.action.unsave") : t("feed.action.save")}
        >
          <Bookmark size={18} strokeWidth={1.5} fill={saved ? "currentColor" : "none"} />
        </button>
      </div>

      {/* 点赞数、说明与时间 */}
      <div className="space-y-1.5 px-4 pt-2 text-[13px] leading-relaxed">
        <p className="font-medium tabular-nums">
          {likeCount > 0 ? t("feed.likeCount", { count: likeCount.toLocaleString() }) : t("feed.noLikes")}
        </p>

        <p className="line-clamp-4">
          <Link to={`/u/${post.user.username}`} className="mr-1.5 font-medium transition-colors duration-150 hover:text-ink-soft">
            {post.user.username}
          </Link>
          <span className="text-ink-soft">{caption}</span>
          {post.tags.length > 0 && (
            <span className="ml-1.5 text-stone">
              {post.tags.slice(0, 3).map((tag) => `#${tag}`).join(" ")}
            </span>
          )}
        </p>

        {post.commentCount > 0 && (
          <Link to={href} className="block text-stone hover:text-ink-soft">
            {t("feed.viewAllComments", { count: post.commentCount })}
          </Link>
        )}

        <div className="flex items-center gap-2 pt-0.5">
          <Link to={href} className="text-xs text-stone transition-colors duration-150 hover:text-ink">
            {timeAgo(post.createdAt)}
          </Link>
          {post.city && !post.locationName && (
            <span className="text-xs text-stone">· {cityLabel}</span>
          )}
        </div>
      </div>
    </article>
  );
}


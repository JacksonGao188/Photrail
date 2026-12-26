import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Bookmark, Heart, MessageCircle, Share2 } from "lucide-react";
import type { Post } from "@photrail/shared";
import { useAuth } from "@/auth/AuthContext";
import { useSharePost } from "@/components/SharePost";
import { useToast } from "@/components/Toast";
import { useLocale } from "@/i18n/LocaleContext";
import { cn } from "@/lib/utils";
import * as api from "@/api";

type SocialPost = Pick<
  Post,
  "id" | "title" | "liked" | "likeCount" | "commentCount" | "saved"
>;

interface ContentActionsProps {
  post: SocialPost;
  /** 分享时使用的站内路径，默认指向这条动态 */
  shareHref?: string;
  className?: string;
  showSave?: boolean;
}

/**
 * 详情页通用的点赞 / 评论 / 转发 / 收藏操作栏。
 * 照片、视频、随笔、AI 攻略与路线共用同一套行为，避免只有图片能互动。
 */
export function ContentActions({ post, shareHref, className, showSave = true }: ContentActionsProps) {
  const { user } = useAuth();
  const { t } = useLocale();
  const { toast } = useToast();
  const { openShare } = useSharePost();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [liked, setLiked] = useState(post.liked);
  const [likeCount, setLikeCount] = useState(post.likeCount);
  const [saved, setSaved] = useState(post.saved);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLiked(post.liked);
    setLikeCount(post.likeCount);
    setSaved(post.saved);
  }, [post.id, post.liked, post.likeCount, post.saved]);

  async function act(kind: "like" | "save") {
    if (!user) {
      toast(t("feed.loginToEngage"), "info");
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
      void queryClient.invalidateQueries({ queryKey: ["posts"] });
      void queryClient.invalidateQueries({ queryKey: ["post", post.id] });
      void queryClient.invalidateQueries({ queryKey: ["guide"] });
    } catch (err) {
      toast(err instanceof Error ? err.message : t("feed.actionFailed"), "error");
    } finally {
      setBusy(false);
    }
  }

  function share() {
    openShare({
      id: post.id,
      title: post.title,
      href: shareHref || `/posts/${post.id}`,
    });
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <button
        type="button"
        onClick={() => void act("like")}
        className={cn("btn-ghost btn-sm", liked && "text-like")}
        aria-label={liked ? t("feed.action.unlike") : t("feed.action.like")}
      >
        <Heart size={17} fill={liked ? "currentColor" : "none"} />
        {t("feed.likeCountLabel", { count: likeCount || 0 })}
      </button>
      <Link
        to={`/posts/${post.id}#comments`}
        className="btn-ghost btn-sm"
        aria-label={t("feed.viewComments")}
        onClick={(event) => {
          if (window.location.pathname !== `/posts/${post.id}`) return;
          event.preventDefault();
          document.getElementById("comments")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      >
        <MessageCircle size={16} />
        {t("feed.commentCountLabel", { count: post.commentCount || 0 })}
      </Link>
      <button
        type="button"
        onClick={() => void share()}
        className="btn-ghost btn-sm"
        aria-label={t("feed.action.forward")}
      >
        <Share2 size={16} />
        {t("feed.action.forward")}
      </button>
      {showSave && (
        <button
          type="button"
          onClick={() => void act("save")}
          className={cn("btn-ghost btn-sm ml-auto", saved && "text-ink")}
          aria-label={saved ? t("feed.action.unsave") : t("feed.action.save")}
        >
          <Bookmark size={16} fill={saved ? "currentColor" : "none"} />
          {saved ? t("feed.savedState") : t("feed.action.save")}
        </button>
      )}
    </div>
  );
}

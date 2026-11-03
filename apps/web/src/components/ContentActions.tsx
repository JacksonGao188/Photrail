import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Bookmark, Heart, MessageCircle, Share2 } from "lucide-react";
import type { Post } from "@trailog/shared";
import { useAuth } from "@/auth/AuthContext";
import { useToast } from "@/components/Toast";
import { cn } from "@/lib/utils";
import * as api from "@/lib/api";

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
  const { toast } = useToast();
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
      toast("登录后就可以互动啦", "info");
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
      void queryClient.invalidateQueries({ queryKey: ["posts"] });
      void queryClient.invalidateQueries({ queryKey: ["post", post.id] });
      void queryClient.invalidateQueries({ queryKey: ["guide"] });
    } catch (err) {
      toast(err instanceof Error ? err.message : "操作失败", "error");
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    const path = shareHref || `/posts/${post.id}`;
    const url = `${window.location.origin}${path}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: post.title || "行迹 Trailog", url });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      toast("链接已复制，转发给同行的朋友吧");
    } catch {
      toast(url, "info");
    }
  }

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <button
        type="button"
        onClick={() => void act("like")}
        className={cn("btn-ghost btn-sm", liked && "text-like")}
        aria-label={liked ? "取消点赞" : "点赞"}
      >
        <Heart size={17} fill={liked ? "currentColor" : "none"} />
        {likeCount || 0} 喜欢
      </button>
      <Link
        to={`/posts/${post.id}#comments`}
        className="btn-ghost btn-sm"
        aria-label="查看评论"
        onClick={(event) => {
          if (window.location.pathname !== `/posts/${post.id}`) return;
          event.preventDefault();
          document.getElementById("comments")?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
      >
        <MessageCircle size={16} />
        {post.commentCount || 0} 评论
      </Link>
      <button type="button" onClick={() => void share()} className="btn-ghost btn-sm" aria-label="转发">
        <Share2 size={16} />
        转发
      </button>
      {showSave && (
        <button
          type="button"
          onClick={() => void act("save")}
          className={cn("btn-ghost btn-sm ml-auto", saved && "text-ink")}
          aria-label={saved ? "取消收藏" : "收藏"}
        >
          <Bookmark size={16} fill={saved ? "currentColor" : "none"} />
          {saved ? "已收藏" : "收藏"}
        </button>
      )}
    </div>
  );
}

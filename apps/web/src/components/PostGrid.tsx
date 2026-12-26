import { Link } from "react-router-dom";
import {
  Heart,
  MessageCircle,
  Play,
  Route as RouteIcon,
  Sparkles,
} from "lucide-react";
import type { Post } from "@photrail/shared";
import { postHref } from "@/components/PostCard";
import {
  getRoutePoints,
  isRoutePost,
  PostManageActions,
  PostVisual,
} from "@/components/PostVisual";
import { useLocale } from "@/i18n/LocaleContext";
import { cn } from "@/lib/utils";

interface PostGridProps {
  posts: Post[];
  className?: string;
  manageable?: boolean;
  onEdit?: (post: Post) => void;
  onDelete?: (post: Post) => void;
}

export function PostGrid({ posts, className, manageable, onEdit, onDelete }: PostGridProps) {
  return (
    <div className={cn("grid grid-cols-3 gap-[3px] sm:gap-2", className)}>
      {posts.map((post, i) => (
        <PostTile
          key={post.id}
          post={post}
          index={i}
          manageable={manageable}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}

interface PostTileProps {
  post: Post;
  index?: number;
  manageable?: boolean;
  onEdit?: (post: Post) => void;
  onDelete?: (post: Post) => void;
}

export function PostTile({
  post,
  index = 0,
  manageable = false,
  onEdit,
  onDelete,
}: PostTileProps) {
  const { t } = useLocale();
  const isRoute = isRoutePost(post);
  // 带逐日坐标的 AI 攻略，封面 GuideArtwork 左上角已自带「AI 攻略」角标，
  // 外层再叠一次会重复。
  const guideArtworkHasBadge =
    post.type === "guide" && getRoutePoints(post.metadata?.waypoints).length > 1;
  const isGuide = post.type === "guide" && !isRoute && !guideArtworkHasBadge;

  return (
    <div className="group relative aspect-square overflow-hidden bg-mist">
      <Link
        to={postHref(post)}
        className="absolute inset-0 block"
        aria-label={post.title || post.content.slice(0, 30) || t("feed.viewPost")}
      >
        <PostVisual
          post={post}
          index={index}
          variant="tile"
          className="h-full w-full"
          reserveActions={manageable}
        />

        <div className="pointer-events-none absolute inset-0 z-10 hidden items-center justify-center gap-5 bg-black/35 text-[13px] font-semibold text-white opacity-0 transition group-hover:opacity-100 sm:flex">
          <span className="flex items-center gap-1.5">
            <Heart size={16} fill="currentColor" />
            {post.likeCount}
          </span>
          <span className="flex items-center gap-1.5">
            <MessageCircle size={16} fill="currentColor" />
            {post.commentCount}
          </span>
        </div>
      </Link>

      <div className="pointer-events-none absolute left-2 top-2 z-10 flex flex-wrap gap-1">
        {isRoute && <TileBadge icon={RouteIcon} label={t("feed.route")} />}
        {isGuide && <TileBadge icon={Sparkles} label={t("feed.typeLabel.guide")} />}
        {post.type === "video" && <TileBadge icon={Play} label={t("feed.videoBadge")} filled />}
        {post.media.length > 1 && (
          <span className="rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur">
            +{post.media.length - 1}
          </span>
        )}
      </div>

      {manageable && (
        <PostManageActions
          onEdit={onEdit ? () => onEdit(post) : undefined}
          onDelete={onDelete ? () => onDelete(post) : undefined}
        />
      )}
    </div>
  );
}

function TileBadge({
  icon: Icon,
  label,
  filled = false,
}: {
  icon: typeof Play;
  label: string;
  filled?: boolean;
}) {
  return (
    <span className="flex items-center gap-0.5 rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur">
      <Icon size={8} fill={filled ? "currentColor" : "none"} />
      {label}
    </span>
  );
}

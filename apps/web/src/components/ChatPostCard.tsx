import { Link } from "react-router-dom";
import type { ChatPostSnapshot, Media, Post } from "@photrail/shared";
import { PostVisual } from "@/components/PostVisual";
import { Watermark } from "@/components/Watermark";
import { useLocale } from "@/i18n/LocaleContext";
import type { MessageKey } from "@/i18n/LocaleContext";
import { chatPostHref } from "@/lib/chat";
import { formatDate } from "@/lib/utils";

const TYPE_LABEL: Record<string, MessageKey> = {
  photo: "assistant.post.type.photo",
  video: "assistant.post.type.video",
  text: "assistant.post.type.text",
  guide: "assistant.post.type.guide",
};

/**
 * 把聊天里的动态快照还原成 PostVisual 需要的 Post 形状。
 * 这样聊天缩略图与首页列表共用同一套渲染：封面模版、照片滤镜、视频首帧、
 * 实况照片、文字封面、AI 攻略与路线地图都会保持一致。
 */
function snapshotAsPost(snapshot: ChatPostSnapshot): Post {
  const author = snapshot.author;
  const media: Media[] =
    snapshot.media && snapshot.media.length > 0
      ? snapshot.media
      : snapshot.coverUrl
        ? [
            {
              id: `${snapshot.id}-cover`,
              kind: snapshot.mediaKind ?? "image",
              url: snapshot.coverUrl,
              thumbUrl: snapshot.coverUrl,
              originalUrl: snapshot.coverUrl,
              width: 0,
              height: 0,
              durationSec: 0,
              filter: "original",
              exif: {},
              sortOrder: 0,
            },
          ]
        : [];

  return {
    id: snapshot.id,
    type: snapshot.type,
    title: snapshot.title,
    content: snapshot.content,
    city: snapshot.city,
    locationName: "",
    lat: null,
    lng: null,
    poi: null,
    user: {
      id: author?.id ?? "",
      username: author?.username ?? "",
      displayName: author?.displayName ?? "",
      avatarUrl: author?.avatarUrl ?? "",
      bio: "",
      gender: author?.gender,
      cameraBrand: author?.cameraBrand,
      cameraBrandMark: author?.cameraBrandMark,
      homeCity: "",
      watermarkTemplate: author?.watermarkTemplate ?? "classic",
      watermarkEnabled: author?.watermarkEnabled ?? true,
      createdAt: snapshot.createdAt ?? "",
    },
    media,
    metadata: {
      ...(snapshot.metadata ?? {}),
      ...(snapshot.guideId ? { guideId: snapshot.guideId } : {}),
      ...(snapshot.routeId ? { routeId: snapshot.routeId } : {}),
    },
    tags: [],
    visibility: "public",
    likeCount: 0,
    commentCount: 0,
    saveCount: 0,
    liked: false,
    saved: false,
    createdAt: snapshot.createdAt ?? "",
  } as Post;
}

/** 聊天框里的动态卡片：视觉部分与首页信息流完全一致。 */
export function ChatPostCard({ post }: { post: ChatPostSnapshot }) {
  const { t } = useLocale();
  const view = snapshotAsPost(post);
  const media = view.media[0];
  const typeKey = TYPE_LABEL[post.type];

  return (
    <Link
      to={chatPostHref(post)}
      className="block w-[260px] max-w-full overflow-hidden rounded-2xl border border-line bg-paper transition hover:border-ink/30"
    >
      <div className="relative overflow-hidden">
        <PostVisual post={view} variant="feed" className="aspect-[4/5]" />
        {media && (
          <Watermark
            template={view.user.watermarkTemplate}
            enabled={view.user.watermarkEnabled}
            username={view.user.username}
            displayName={view.user.displayName}
            gender={view.user.gender}
            cameraBrand={view.user.cameraBrand}
            cameraBrandMark={view.user.cameraBrandMark}
            city={post.city}
            date={post.createdAt ? formatDate(post.createdAt) : ""}
            exif={media.exif}
            compact
          />
        )}
      </div>
      <div className="space-y-1 p-3">
        <p className="text-[11px] font-medium tracking-[0.02em] text-stone">
          {typeKey ? t(typeKey) : t("assistant.post.type.default")}
          {post.city ? ` · ${post.city}` : ""}
        </p>
        <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink">
          {post.title || post.content || t("assistant.post.untitled")}
        </p>
        {post.content && post.title && (
          <p className="line-clamp-2 text-[11px] leading-relaxed text-stone">{post.content}</p>
        )}
        {post.author && (
          <p className="truncate text-[11px] text-stone">@{post.author.username}</p>
        )}
      </div>
    </Link>
  );
}

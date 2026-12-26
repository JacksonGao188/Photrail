import { useEffect, useState, type MouseEvent } from "react";
import { ChevronLeft, ChevronRight, Loader2, Pencil, Play, Trash2 } from "lucide-react";
import { formatDistance, formatDuration } from "@photrail/shared";
import type { GuideContent, Media, Post } from "@photrail/shared";
import { CoverOverlay, TextCoverArtwork, isCoverTemplate } from "@/components/CoverTemplate";
import { LivePhotoView } from "@/components/LivePhotoView";
import { SmartImage } from "@/components/SmartImage";
import { useLocale } from "@/i18n/LocaleContext";
import { cn, filterClass, formatDate, gradientFor } from "@/lib/utils";

export type PostVisualVariant = "mini" | "tile" | "feed" | "wide";

export interface RouteArtPoint {
  name?: string;
  lat: number;
  lng: number;
}

interface PostVisualProps {
  post: Post;
  index?: number;
  variant?: PostVisualVariant;
  className?: string;
  reserveActions?: boolean;
  onMediaIndexChange?: (index: number) => void;
}

/**
 * 动态内容的统一缩略视觉：图片 / 视频取首帧，路线画微缩地图，
 * AI 攻略与纯文字使用排版封面。列表、网格、个人主页共用这一处逻辑。
 */
export function PostVisual({
  post,
  index = 0,
  variant = "tile",
  className,
  reserveActions = false,
  onMediaIndexChange,
}: PostVisualProps) {
  const { t } = useLocale();
  const mediaList = post.media ?? [];
  const [active, setActive] = useState(0);

  useEffect(() => {
    setActive(0);
    onMediaIndexChange?.(0);
    // 仅在切换动态时归零，避免封面因外部重渲染闪回第一张。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post.id]);

  const media = mediaList[active] ?? mediaList[0];
  const coverTemplate = isCoverTemplate(post.metadata?.coverTemplate)
    ? post.metadata.coverTemplate
    : undefined;
  const coverTitle = post.title?.trim() || post.content?.trim() || "";
  const coverDate = post.createdAt ? formatDate(post.createdAt) : "";

  if (media) {
    if (variant === "feed" && mediaList.length > 1) {
      const go = (delta: number) => (event: MouseEvent<HTMLButtonElement>) => {
        event.preventDefault();
        event.stopPropagation();
        const next = (active + delta + mediaList.length) % mediaList.length;
        setActive(next);
        onMediaIndexChange?.(next);
      };

      return (
        <div className={cn("relative overflow-hidden bg-mist", className)}>
          <MediaArtwork
            media={media}
            post={post}
            index={index}
            variant={variant}
            className="h-full w-full"
          />
          <CoverOverlay
            template={coverTemplate}
            title={coverTitle}
            city={post.city}
            date={coverDate}
            variant={variant}
          />

          {/* 右上角张数角标，与详情页保持一致 */}
          {media.kind !== "video" && (
            <span className="absolute right-3 top-3 z-20 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium tabular-nums text-white backdrop-blur">
              {active + 1} / {mediaList.length}
            </span>
          )}

          <button
            type="button"
            onClick={go(-1)}
            className="absolute left-2 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur transition hover:bg-black/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            aria-label={t("feed.prevImage")}
          >
            <ChevronLeft size={17} />
          </button>
          <button
            type="button"
            onClick={go(1)}
            className="absolute right-2 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur transition hover:bg-black/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
            aria-label={t("feed.nextImage")}
          >
            <ChevronRight size={17} />
          </button>

          <div className="pointer-events-none absolute inset-x-0 bottom-2.5 z-20 flex justify-center">
            <div className="flex items-center gap-1.5 rounded-full bg-black/25 px-2 py-1 backdrop-blur-sm">
              {mediaList.map((item, i) => (
                <span
                  key={`${item.url}-${i}`}
                  className={cn(
                    "h-1.5 w-1.5 rounded-full transition",
                    i === active
                      ? "bg-white shadow-[0_0_3px_rgba(0,0,0,0.5)]"
                      : "bg-white/45",
                  )}
                />
              ))}
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className={cn("relative overflow-hidden", className)}>
        <MediaArtwork
          media={media}
          post={post}
          index={index}
          variant={variant}
          className="h-full w-full"
        />
        <CoverOverlay
          template={coverTemplate}
          title={coverTitle}
          city={post.city}
          date={coverDate}
          variant={variant}
        />
      </div>
    );
  }

  const points = getRoutePoints(post.metadata?.waypoints);
  if (isRoutePost(post)) {
    return (
      <RouteArtwork
        points={points}
        title={post.title}
        city={post.city}
        distanceMeters={Number(post.metadata?.distanceMeters || post.metadata?.distance || 0)}
        durationSeconds={Number(post.metadata?.durationSeconds || post.metadata?.duration || 0)}
        variant={variant}
        className={className}
        reserveActions={reserveActions}
      />
    );
  }

  if (post.type === "guide") {
    return (
      <GuideArtwork
        title={post.title}
        city={post.city}
        days={Number(post.metadata?.days || 0)}
        budget={Number(post.metadata?.budget || 0)}
        highlights={stringList(post.metadata?.highlights)}
        points={points}
        seed={post.id}
        variant={variant}
        className={className}
        reserveActions={reserveActions}
      />
    );
  }

  return (
    <TextArtwork
      title={post.title}
      content={post.content}
      seed={post.city || post.id}
      template={coverTemplate}
      city={post.city}
      date={coverDate}
      variant={variant}
      className={className}
      reserveActions={reserveActions}
    />
  );
}

export function MediaArtwork({
  media,
  post,
  index = 0,
  variant = "tile",
  className,
}: {
  media: Media;
  post: Post;
  index?: number;
  variant?: PostVisualVariant;
  className?: string;
}) {
  const { t } = useLocale();
  const alt = post.title || post.content.slice(0, 20) || t("feed.mediaAlt");

  if (media.kind === "video") {
    return (
      <div className={cn("relative overflow-hidden bg-ink", className)}>
        <video
          src={`${media.url}#t=0.1`}
          muted
          loop
          playsInline
          preload="metadata"
          aria-label={alt}
          className={cn("h-full w-full object-cover", filterClass(media.filter))}
          onLoadedMetadata={(event) => {
            if (event.currentTarget.currentTime === 0) event.currentTarget.currentTime = 0.1;
          }}
          onMouseEnter={(event) => void event.currentTarget.play().catch(() => undefined)}
          onMouseLeave={(event) => {
            event.currentTarget.pause();
            event.currentTarget.currentTime = 0.1;
          }}
        />
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span
            className={cn(
              "flex items-center justify-center rounded-full border border-white/30 bg-black/35 text-white backdrop-blur transition group-hover:scale-105",
              variant === "tile" || variant === "mini" ? "h-9 w-9" : "h-12 w-12",
            )}
          >
            <Play size={variant === "tile" || variant === "mini" ? 15 : 19} fill="currentColor" className="ml-0.5" />
          </span>
        </span>
      </div>
    );
  }

  if (media.liveVideoUrl) {
    return (
      <LivePhotoView
        videoSrc={media.liveVideoUrl}
        className={cn("bg-mist", className)}
        videoClassName={filterClass(media.filter)}
        compact={variant === "tile" || variant === "mini"}
      >
        <SmartImage
          src={media.thumbUrl || media.url}
          alt={alt}
          seed={post.id}
          className="h-full w-full"
          imgClassName={cn("transition duration-500 group-hover:scale-[1.04]", filterClass(media.filter))}
          eager={index < 3}
        />
      </LivePhotoView>
    );
  }

  return (
    <SmartImage
      src={media.thumbUrl || media.url}
      alt={alt}
      seed={post.id}
      className={cn("bg-mist", className)}
      imgClassName={cn("transition duration-500 group-hover:scale-[1.04]", filterClass(media.filter))}
      eager={index < 3}
    />
  );
}

export function RouteArtwork({
  points,
  title,
  city,
  distanceMeters = 0,
  durationSeconds = 0,
  variant = "tile",
  className,
  reserveActions = false,
  showTitle = true,
}: {
  points: RouteArtPoint[];
  title: string;
  city?: string;
  distanceMeters?: number;
  durationSeconds?: number;
  variant?: PostVisualVariant;
  className?: string;
  reserveActions?: boolean;
  showTitle?: boolean;
}) {
  const { locale, t } = useLocale();
  const large = variant === "feed" || variant === "wide";

  return (
    <div className={cn("relative overflow-hidden bg-[#1b1917] text-white", className)}>
      <div className="absolute inset-0 opacity-20 [background-image:radial-gradient(circle_at_20%_25%,#fff_0.6px,transparent_0.6px)] [background-size:14px_14px]" />
      <MapSketch
        points={points}
        large={large}
        seed={`${title}-${city}-${points.length}`}
        label={t("feed.routeMapAlt", { title: title || t("feed.route") })}
      />

      <div
        className={cn(
          "absolute inset-x-0 bottom-0",
          large ? "p-6" : "p-3",
          reserveActions && !large && "pb-12",
        )}
      >
        <p className={cn("uppercase tracking-[0.22em] text-white/55", large ? "text-[10px]" : "text-[8px]")}>
          {t("feed.routeStops", { city: city || t("feed.route"), stops: points.length })}
        </p>
        {showTitle && (
          <p className={cn("display mt-1 line-clamp-2 font-medium leading-snug", large ? "text-[22px]" : "text-[12px]")}>
            {title || t("feed.untitledRoute")}
          </p>
        )}
        {(distanceMeters > 0 || durationSeconds > 0) && (
          <p className={cn("mt-1 text-white/60", large ? "text-[11px]" : "text-[9px]")}>
            {distanceMeters > 0 ? formatDistance(distanceMeters) : ""}
            {distanceMeters > 0 && durationSeconds > 0 ? " · " : ""}
            {durationSeconds > 0 ? formatDuration(durationSeconds, locale) : ""}
          </p>
        )}
      </div>
    </div>
  );
}

export function GuideArtwork({
  title,
  city,
  days = 0,
  budget = 0,
  highlights = [],
  points = [],
  seed,
  variant = "tile",
  className,
  reserveActions = false,
  showTitle = true,
}: {
  title: string;
  city?: string;
  days?: number;
  budget?: number;
  highlights?: string[];
  /** 逐日行程中的坐标；有 2 个以上时封面改用路线地图 */
  points?: RouteArtPoint[];
  seed: string;
  variant?: PostVisualVariant;
  className?: string;
  reserveActions?: boolean;
  showTitle?: boolean;
}) {
  const { t } = useLocale();
  const large = variant === "feed" || variant === "wide";
  const compactManage = reserveActions && variant === "tile";
  const visibleHighlights = compactManage ? [] : highlights.slice(0, large ? 3 : 2);
  const hasRoute = points.length > 1;

  if (variant === "mini") {
    if (hasRoute) {
      return (
        <div className={cn("relative overflow-hidden bg-[#221a1d] text-white", className)}>
          <MapSketch points={points} large={false} seed={`guide-${seed}`} showStops={false} />
          <div className="absolute inset-0 bg-gradient-to-b from-black/10 via-transparent to-black/55" />
          <span className="display absolute bottom-0.5 left-1/2 -translate-x-1/2 text-[10px] font-semibold leading-none text-white">
            {days > 0 ? `D${days}` : "AI"}
          </span>
        </div>
      );
    }
    return (
      <div
        className={cn("relative flex items-center justify-center overflow-hidden text-white", className)}
        style={{ background: gradientFor(seed) }}
      >
        <div className="absolute inset-0 opacity-[0.15] [background-image:radial-gradient(circle_at_20%_20%,#fff_0.8px,transparent_0.8px)] [background-size:8px_8px]" />
        <span className="display relative text-[13px] font-semibold leading-none">
          {days > 0 ? `D${days}` : "AI"}
        </span>
      </div>
    );
  }

  if (hasRoute) {
    return (
      <div className={cn("relative h-full overflow-hidden bg-[#221a1d] text-white", className)}>
        <MapSketch
          points={points}
          large={large}
          seed={`guide-${seed}`}
          label={t("feed.guideMapAlt", { title: title || t("feed.typeLabel.guide") })}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-black/5" />

        <div
          className={cn(
            "relative flex h-full flex-col justify-between",
            large ? "p-6" : "p-3",
            reserveActions && !large && "pb-12",
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <span
              className={cn(
                "rounded-full bg-ink px-2 py-0.5 font-semibold tracking-wide text-paper shadow-sm",
                large ? "text-[10px]" : "text-[8px]",
              )}
            >
              {t("feed.typeLabel.guide")}
            </span>
            <span className={cn("font-semibold tabular-nums text-white/85", large ? "text-[11px]" : "text-[9px]")}>
              {days > 0 ? t("feed.daysCount", { days }) : ""}
            </span>
          </div>

          <div className={cn("relative", reserveActions && !large && "pb-9")}>
            {showTitle && (
              <p className={cn("display font-medium leading-snug drop-shadow-sm", large ? "line-clamp-3 text-[24px]" : compactManage ? "line-clamp-2 text-[12px]" : "line-clamp-3 text-[13px]")}>
                {title || t("feed.aiGuideTitle")}
              </p>
            )}
            {visibleHighlights.length > 0 && (
              <p className={cn("mt-1 line-clamp-2 leading-relaxed text-white/70", large ? "text-[11px]" : "text-[9px]")}>
                {visibleHighlights.join(" · ")}
              </p>
            )}
            <p className={cn("mt-1.5 text-white/65", large ? "text-[11px]" : "text-[9px]")}>
              {city ? `${city} · ` : ""}
              {budget > 0
                ? t("feed.budget", { amount: Math.round(budget).toLocaleString() })
                : t("feed.stopsItinerary", { count: points.length })}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn("relative flex flex-col justify-between overflow-hidden p-3 text-white", large && "p-6", className)}
      style={{ background: gradientFor(seed) }}
    >
      <div className="absolute inset-0 opacity-[0.13] [background-image:radial-gradient(circle_at_20%_20%,#fff_0.8px,transparent_0.8px)] [background-size:15px_15px]" />
      <span
        className={cn(
          "display pointer-events-none absolute -right-1 top-5 leading-none tracking-tighter text-white/10",
          large ? "text-[110px]" : "text-[64px]",
        )}
      >
        {days > 0 ? `D${days}` : "AI"}
      </span>
      <p className={cn("relative uppercase text-white/65", large ? "text-[10px] tracking-[0.24em]" : "text-[8px] tracking-[0.22em]")}>
        {city || t("feed.destination")} · {days > 0 ? t("feed.daysCount", { days }) : t("feed.aiGenerated")}
      </p>
      <div className={cn("relative", reserveActions && !large && "pb-9")}>
        {showTitle && (
          <p className={cn("display font-medium leading-snug", large ? "line-clamp-3 text-[24px]" : compactManage ? "line-clamp-2 text-[12px]" : "line-clamp-3 text-[13px]")}>
            {title || t("feed.aiGuideTitle")}
          </p>
        )}
        {visibleHighlights.length > 0 && (
          <p className={cn("mt-1 line-clamp-2 leading-relaxed text-white/70", large ? "text-[11px]" : "text-[9px]")}>
            {visibleHighlights.join(" · ")}
          </p>
        )}
        <p className={cn("mt-1.5 text-white/60", large ? "text-[11px]" : "text-[9px]")}>
          {budget > 0
            ? t("feed.budget", { amount: Math.round(budget).toLocaleString() })
            : t("feed.viewDailyItinerary")}
        </p>
      </div>
    </div>
  );
}

export function TextArtwork({
  title,
  content,
  seed,
  template,
  city,
  date,
  variant = "tile",
  className,
  reserveActions = false,
}: {
  title?: string;
  content?: string;
  seed: string;
  template?: string;
  city?: string;
  date?: string;
  variant?: PostVisualVariant;
  className?: string;
  reserveActions?: boolean;
}) {
  const large = variant === "feed" || variant === "wide";
  // 旧随记没有存模版字段，默认用「大字」排版，让列表缩略图不空。
  const coverTemplate = isCoverTemplate(template)
    ? template
    : template === undefined
      ? "headline"
      : undefined;

  if (coverTemplate && coverTemplate !== "none") {
    return (
      <TextCoverArtwork
        template={coverTemplate}
        title={title || content}
        body={title ? content : undefined}
        city={city}
        date={date}
        seed={seed}
        variant={variant}
        reserveActions={reserveActions}
        className={className}
      />
    );
  }

  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden p-4 text-center text-white",
        large && "p-8",
        className,
      )}
      style={{ background: gradientFor(seed) }}
    >
      <div className="absolute inset-0 opacity-15 [background-image:radial-gradient(circle_at_20%_20%,#fff_1px,transparent_1px)] [background-size:22px_22px]" />
      <span
        className={cn(
          "display relative line-clamp-5 whitespace-pre-line leading-relaxed text-white/95",
          large ? "text-[20px]" : "text-[12px]",
          reserveActions && !large && "pb-5",
        )}
      >
        {title || content}
      </span>
    </div>
  );
}

/** 个人主页与作品卡片共用的编辑 / 删除浮层。 */
export function PostManageActions({
  onEdit,
  onDelete,
  editLabel,
  deleteLabel,
  editLoading = false,
  className,
}: {
  onEdit?: () => void;
  onDelete?: () => void;
  editLabel?: string;
  deleteLabel?: string;
  editLoading?: boolean;
  className?: string;
}) {
  const { t } = useLocale();
  const resolvedEditLabel = editLabel ?? t("feed.action.edit");
  const resolvedDeleteLabel = deleteLabel ?? t("feed.action.delete");
  if (!onEdit && !onDelete) return null;

  return (
    <div className={cn("absolute inset-x-1 bottom-1 z-20 flex items-center justify-center gap-1 sm:inset-x-2 sm:bottom-2 sm:gap-1.5", className)}>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          disabled={editLoading}
          className="flex items-center gap-1 rounded-full bg-black/60 px-2 py-1.5 text-[10px] font-medium text-white backdrop-blur transition hover:bg-white hover:text-ink disabled:opacity-60 sm:px-2.5"
          aria-label={resolvedEditLabel}
        >
          {editLoading ? <Loader2 size={11} className="animate-spin" /> : <Pencil size={11} />}
          <span className="hidden sm:inline">{resolvedEditLabel}</span>
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          className="flex items-center gap-1 rounded-full bg-black/60 px-2 py-1.5 text-[10px] font-medium text-white backdrop-blur transition hover:bg-like hover:text-paper sm:px-2.5"
          aria-label={resolvedDeleteLabel}
        >
          <Trash2 size={11} />
          <span className="hidden sm:inline">{resolvedDeleteLabel}</span>
        </button>
      )}
    </div>
  );
}

/** 路线与 AI 攻略封面共用的手绘感地图底图。 */
function MapSketch({
  points,
  large,
  seed,
  label,
  showStops = true,
}: {
  points: RouteArtPoint[];
  large: boolean;
  seed: string;
  label?: string;
  showStops?: boolean;
}) {
  const { t } = useLocale();
  const path = routePath(points);
  const patternId = `route-grid-${Math.abs(hashString(seed))}`;

  return (
    <svg
      viewBox="0 0 100 100"
      className="absolute inset-0 h-full w-full"
      role="img"
      aria-label={label || t("feed.mapAlt")}
    >
      <defs>
        <pattern id={patternId} width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#6b6255" strokeWidth="0.35" opacity="0.45" />
        </pattern>
      </defs>
      <rect width="100" height="100" fill={`url(#${patternId})`} />
      <g fill="none" stroke="#736958" strokeWidth="0.55" opacity="0.28">
        <path d="M-10 76 C 18 62, 28 40, 48 48 S 72 70, 110 54" />
        <path d="M-10 88 C 22 74, 34 52, 54 60 S 80 80, 110 66" />
      </g>
      {path ? (
        <>
          <path d={path} fill="none" stroke="#fbfaf6" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.22" />
          <path d={path} fill="none" stroke="#ff8db4" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <path
          d="M 24 70 C 36 60, 32 42, 50 44 S 70 58, 80 34"
          fill="none"
          stroke="#ff8db4"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeDasharray="4 3"
        />
      )}
      {showStops &&
        normalizeRoutePoints(points).slice(0, 8).map((point, i) => (
          <g key={`${point.x}-${point.y}-${i}`}>
            <circle cx={point.x} cy={point.y} r={large ? 3.8 : 3.6} fill="#1b1917" stroke="#fbfaf6" strokeWidth="1.1" />
            <text
              x={point.x}
              y={point.y + 1.1}
              textAnchor="middle"
              fill="#fbfaf6"
              fontSize={large ? 3.2 : 2.9}
              fontWeight="700"
              fontFamily="Inter, sans-serif"
            >
              {i + 1}
            </text>
          </g>
        ))}
    </svg>
  );
}

/** 从完整攻略内容中推导地图点，供个人主页 / 攻略工坊直接渲染封面。 */
export function getGuidePoints(content?: GuideContent | null): RouteArtPoint[] {
  const points: RouteArtPoint[] = [];
  const seen = new Set<string>();
  for (const day of content?.days ?? []) {
    for (const item of day.items ?? []) {
      if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) continue;
      const lat = item.lat as number;
      const lng = item.lng as number;
      if (lat === 0 || lng === 0) continue;
      const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      points.push({ name: item.poiName || item.title, lat, lng });
    }
  }
  return points;
}

export function getRoutePoints(value: unknown): RouteArtPoint[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const lat = Number(record.lat);
    const lng = Number(record.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
    return [{
      name: typeof record.name === "string" ? record.name : undefined,
      lat,
      lng,
    }];
  });
}

export function isRoutePost(post: Post): boolean {
  if (post.type !== "guide") return false;
  // AI 攻略也会带 waypoints 画地图，只有保存的路线才用路线卡片样式。
  return Boolean(post.metadata?.routeId);
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function normalizeRoutePoints(points: RouteArtPoint[]): { x: number; y: number }[] {
  if (points.length === 0) return [];
  const lngs = points.map((point) => point.lng);
  const lats = points.map((point) => point.lat);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const spanLng = Math.max(maxLng - minLng, 0.001);
  const spanLat = Math.max(maxLat - minLat, 0.001);
  return points.map((point) => ({
    x: 14 + ((point.lng - minLng) / spanLng) * 72,
    y: 78 - ((point.lat - minLat) / spanLat) * 48,
  }));
}

function routePath(points: RouteArtPoint[]): string {
  const normalized = normalizeRoutePoints(points);
  if (normalized.length < 2) return "";
  return normalized
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(" ");
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i++) hash = (hash * 31 + value.charCodeAt(i)) | 0;
  return hash;
}

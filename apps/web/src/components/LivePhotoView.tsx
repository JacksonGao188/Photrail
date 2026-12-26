import { useEffect, useRef, useState, type ReactNode } from "react";
import { VolumeX } from "lucide-react";
import { useLocale } from "@/i18n/LocaleContext";
import { cn } from "@/lib/utils";

interface LivePhotoViewProps {
  videoSrc?: string;
  children: ReactNode;
  className?: string;
  videoClassName?: string;
  /** 网格 / 列表缩略图用小号 LIVE 标记 */
  compact?: boolean;
  fit?: "cover" | "contain";
}

/**
 * 实况照片展示：平时是静帧，鼠标悬停或点击 LIVE 角标后播放动态片段。
 * 优先带声音播放；浏览器拦截有声自动播放时退化为静音，点击 LIVE 角标可开启声音。
 * 视频层不接收指针事件，因此不会影响外层链接、轮播和点击进入详情。
 */
export function LivePhotoView({
  videoSrc,
  children,
  className,
  videoClassName,
  compact = false,
  fit = "cover",
}: LivePhotoViewProps) {
  const { t } = useLocale();
  const [playing, setPlaying] = useState(false);
  const [silent, setSilent] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    setPlaying(false);
    setSilent(false);
  }, [videoSrc]);

  useEffect(() => {
    if (!playing) return;
    const video = videoRef.current;
    if (!video) return;

    if (video.readyState > 0) video.currentTime = 0;
    video.muted = false;
    setSilent(false);
    const attempt = video.play();
    if (attempt) {
      attempt.catch(() => {
        // 浏览器要求先有用户手势才允许有声播放：先静音播起来。
        video.muted = true;
        setSilent(true);
        video.play().catch(() => setPlaying(false));
      });
    }
  }, [playing, videoSrc]);

  if (!videoSrc) return <>{children}</>;

  function toggleSound() {
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    setSilent(false);
    video.play().catch(() => {
      video.muted = true;
      setSilent(true);
    });
  }

  return (
    <div
      className={cn("relative overflow-hidden", className)}
      onMouseEnter={() => setPlaying(true)}
      onMouseLeave={() => setPlaying(false)}
      data-live-photo=""
    >
      {children}
      {playing && (
        <video
          ref={videoRef}
          src={videoSrc}
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-0 h-full w-full",
            fit === "contain" ? "object-contain" : "object-cover",
            videoClassName,
          )}
          onError={() => setPlaying(false)}
        />
      )}
      <button
        type="button"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!playing) {
            setPlaying(true);
            return;
          }
          if (silent) {
            toggleSound();
            return;
          }
          setPlaying(false);
        }}
        aria-label={
          playing
            ? silent
              ? t("feed.live.enableSound")
              : t("feed.live.pause")
            : t("feed.live.play")
        }
        aria-pressed={playing}
        title={
          playing
            ? silent
              ? t("feed.live.enableSoundTitle")
              : t("feed.live.pauseShort")
            : t("feed.live.playShort")
        }
        className={cn(
          "absolute left-2 top-2 z-20 flex items-center gap-1 rounded-full border border-white/30 bg-black/45 font-semibold uppercase tracking-[0.14em] text-white backdrop-blur transition hover:bg-black/65",
          compact ? "px-1.5 py-0.5 text-[8px]" : "px-2 py-1 text-[9px]",
        )}
      >
        {playing && silent ? (
          <VolumeX size={compact ? 8 : 10} strokeWidth={2.5} />
        ) : (
          <span
            className={cn(
              "rounded-full bg-white",
              compact ? "h-1 w-1" : "h-1.5 w-1.5",
              playing && "animate-pulse",
            )}
          />
        )}
        LIVE
      </button>
    </div>
  );
}
